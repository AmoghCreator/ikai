import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join } from 'path';
import { createHash, randomUUID } from 'crypto';
import type { GraphIndex, GraphNodeEntry, GraphEdgeEntry, EdgeType } from '../schema/types.js';
import { readNodeFile, listNodeFiles, computeContentHash, nodeRelativePath } from './node-file.js';

const GRAPH_JSON = 'graph.json';

/**
 * Read .ikai/graph.json. Returns empty index if missing.
 */
export function readGraphIndex(ikaiDir: string): GraphIndex {
  const filePath = join(ikaiDir, GRAPH_JSON);
  if (!existsSync(filePath)) {
    return emptyIndex('');
  }
  const raw = readFileSync(filePath, 'utf-8');
  return JSON.parse(raw) as GraphIndex;
}

/**
 * Write graph.json to .ikai/.
 */
export function writeGraphIndex(ikaiDir: string, index: GraphIndex): void {
  index.generated_at = new Date().toISOString();
  const filePath = join(ikaiDir, GRAPH_JSON);
  writeFileSync(filePath, JSON.stringify(index, null, 2), 'utf-8');
}

/**
 * Create an empty graph index.
 */
export function emptyIndex(namespace: string): GraphIndex {
  return {
    version: 1,
    namespace,
    generated_at: new Date().toISOString(),
    nodes: [],
    edges: [],
  };
}

/**
 * Rebuild graph.json from all nodes/*.md files. Full scan.
 */
export function rebuildGraphIndex(namespaceRoot: string, namespace: string): GraphIndex {
  const nodesDir = join(namespaceRoot, 'nodes');
  const files = listNodeFiles(nodesDir);
  const index = emptyIndex(namespace);

  for (const filePath of files) {
    const node = readNodeFile(filePath);
    const hash = computeContentHash(filePath);
    const relPath = nodeRelativePath(filePath, namespaceRoot);

    index.nodes.push({
      id: node.id,
      title: node.title,
      type: node.type,
      file: relPath,
      body: node.body,
      content_hash: hash,
      sources: node.sources,
      authority: node.authority,
      last_confirmed_at: node.last_confirmed_at,
      created_at: node.created_at,
      updated_at: node.updated_at,
    });

    // Extract edges from frontmatter
    for (const edge of node.edges) {
      const from = edge.from ?? node.id;
      const to = edge.to ?? node.id;
      if (from === to) continue;

      const edgeId = deterministicEdgeId(from, to, edge.type);
      // Avoid duplicates
      if (!index.edges.some((e) => e.id === edgeId)) {
        index.edges.push({
          id: edgeId,
          from,
          to,
          type: edge.type,
          weight: edge.weight ?? 0.5,
        });
      }
    }
  }

  // Preserve edges from existing graph.json that reference valid nodes but
  // were not found in frontmatter (guards against data loss from older ingests
  // that wrote edges only to graph.json).
  const ikaiDir = join(namespaceRoot, '.ikai');
  const existingIndex = readGraphIndex(ikaiDir);
  const validNodeIds = new Set(index.nodes.map((n) => n.id));
  for (const edge of existingIndex.edges) {
    if (!validNodeIds.has(edge.from) || !validNodeIds.has(edge.to)) continue;
    if (index.edges.some((e) => e.id === edge.id)) continue;
    index.edges.push(edge);
  }

  return index;
}

/**
 * Add or update a node entry in the index.
 */
export function upsertNodeEntry(index: GraphIndex, entry: GraphNodeEntry): void {
  const idx = index.nodes.findIndex((n) => n.id === entry.id);
  if (idx >= 0) {
    index.nodes[idx] = entry;
  } else {
    index.nodes.push(entry);
  }
}

/**
 * Remove a node entry from the index by ID.
 */
export function removeNodeEntry(index: GraphIndex, nodeId: string): void {
  index.nodes = index.nodes.filter((n) => n.id !== nodeId);
  // Also remove all edges involving this node
  index.edges = index.edges.filter((e) => e.from !== nodeId && e.to !== nodeId);
}

/**
 * Add an edge to the index. Skips if duplicate.
 */
export function addEdgeEntry(index: GraphIndex, edge: GraphEdgeEntry): void {
  if (!index.edges.some((e) => e.id === edge.id)) {
    index.edges.push(edge);
  }
}

/**
 * Remove an edge from the index by ID.
 */
export function removeEdgeEntry(index: GraphIndex, edgeId: string): void {
  index.edges = index.edges.filter((e) => e.id !== edgeId);
}

/**
 * Generate a deterministic edge ID from (from, to, type).
 */
export function deterministicEdgeId(from: string, to: string, type: EdgeType): string {
  const hash = createHash('sha256').update(`${from}:${to}:${type}`).digest('hex');
  // Format as UUID v4-like for consistency
  return [hash.slice(0, 8), hash.slice(8, 12), hash.slice(12, 16), hash.slice(16, 20), hash.slice(20, 32)].join('-');
}

/**
 * Find a node in the index by ID.
 */
export function findNodeInIndex(index: GraphIndex, nodeId: string): GraphNodeEntry | undefined {
  return index.nodes.find((n) => n.id === nodeId);
}
