import { join } from 'path';
import { existsSync } from 'fs';
import type { GraphIndex, GraphNodeEntry } from '../schema/types.js';
import {
  readGraphIndex,
  listNodeFiles,
  readNodeFile,
  computeContentHash,
  nodeRelativePath,
} from '../local/index.js';

export type ChangeType = 'body' | 'edges' | 'title' | 'frontmatter';

export interface DiffEntry {
  id: string;
  file: string;
  title: string;
  status: 'modified' | 'new' | 'deleted' | 'parse-error' | 'unchanged';
  changes: ChangeType[];
  error?: string;
}

export interface DiffResult {
  entries: DiffEntry[];
  modified: DiffEntry[];
  new_nodes: DiffEntry[];
  deleted: DiffEntry[];
  errors: DiffEntry[];
  unchanged: number;
}

/**
 * Compare nodes/*.md files against graph.json to detect changes.
 */
export function computeLocalDiff(namespaceRoot: string): DiffResult {
  const ikaiDir = join(namespaceRoot, '.ikai');
  const nodesDir = join(namespaceRoot, 'nodes');
  const index = readGraphIndex(ikaiDir);

  const entries: DiffEntry[] = [];
  const nodeFiles = listNodeFiles(nodesDir);

  // Track which graph.json entries have been seen
  const seenIds = new Set<string>();

  // Check each .md file against graph.json
  for (const filePath of nodeFiles) {
    const relPath = nodeRelativePath(filePath, namespaceRoot);

    let node;
    try {
      node = readNodeFile(filePath);
    } catch (err) {
      entries.push({
        id: '',
        file: relPath,
        title: '',
        status: 'parse-error',
        changes: [],
        error: String(err),
      });
      continue;
    }

    seenIds.add(node.id);
    const indexEntry = index.nodes.find((n) => n.id === node.id);

    if (!indexEntry) {
      // File exists but not in graph.json → new (untracked)
      entries.push({
        id: node.id,
        file: relPath,
        title: node.title,
        status: 'new',
        changes: [],
      });
      continue;
    }

    // Compare content hash
    const currentHash = computeContentHash(filePath);
    if (currentHash === indexEntry.content_hash) {
      entries.push({
        id: node.id,
        file: relPath,
        title: node.title,
        status: 'unchanged',
        changes: [],
      });
      continue;
    }

    // Detect specific change types
    const changes: ChangeType[] = [];
    if (node.body !== indexEntry.body) changes.push('body');
    if (node.title !== indexEntry.title) changes.push('title');
    if (JSON.stringify(node.edges) !== JSON.stringify(extractEdgesFromIndex(index, node.id))) {
      changes.push('edges');
    }
    if (changes.length === 0) changes.push('frontmatter');

    entries.push({
      id: node.id,
      file: relPath,
      title: node.title,
      status: 'modified',
      changes,
    });
  }

  // Check for deleted nodes (in graph.json but .md file missing)
  for (const entry of index.nodes) {
    if (seenIds.has(entry.id)) continue;
    const filePath = join(namespaceRoot, entry.file);
    if (!existsSync(filePath)) {
      entries.push({
        id: entry.id,
        file: entry.file,
        title: entry.title,
        status: 'deleted',
        changes: [],
      });
    }
  }

  return {
    entries,
    modified: entries.filter((e) => e.status === 'modified'),
    new_nodes: entries.filter((e) => e.status === 'new'),
    deleted: entries.filter((e) => e.status === 'deleted'),
    errors: entries.filter((e) => e.status === 'parse-error'),
    unchanged: entries.filter((e) => e.status === 'unchanged').length,
  };
}

/**
 * Extract edge refs from graph.json for a specific node (for comparison).
 */
function extractEdgesFromIndex(index: GraphIndex, nodeId: string): Array<{ to?: string; from?: string; type: string; weight: number }> {
  return index.edges
    .filter((e) => e.from === nodeId)
    .map((e) => ({ to: e.to, type: e.type, weight: e.weight }));
}
