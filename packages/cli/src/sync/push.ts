import { join } from 'path';
import type { GraphIndex } from '../schema/types.js';
import { computeLocalDiff, DiffResult } from './diff-engine.js';
import {
  readNamespaceConfig,
  readGraphIndex,
  writeGraphIndex,
  writeNamespaceConfig,
  readNodeFile,
  computeContentHash,
} from '../local/index.js';
import type { StoreRouter } from '../store/index.js';

export interface PushResult {
  created: number;
  updated: number;
  deleted: number;
  namespace: string;
  remote: string;
}

export interface PushOptions {
  namespaceRoot: string;
  store: StoreRouter;
  username: string;
  dryRun: boolean;
}

/**
 * Push local changes to the remote store.
 */
export async function pushToRemote(opts: PushOptions): Promise<PushResult> {
  const config = readNamespaceConfig(opts.namespaceRoot);
  const ikaiDir = join(opts.namespaceRoot, '.ikai');
  const diff = computeLocalDiff(opts.namespaceRoot);

  const result: PushResult = {
    created: 0,
    updated: 0,
    deleted: 0,
    namespace: config.namespace,
    remote: config.remote ?? 'default',
  };

  if (opts.dryRun) {
    result.created = diff.new_nodes.length;
    result.updated = diff.modified.length;
    result.deleted = diff.deleted.length;
    return result;
  }

  const now = new Date().toISOString();

  // Create new nodes on remote
  for (const entry of diff.new_nodes) {
    const filePath = join(opts.namespaceRoot, entry.file);
    const node = readNodeFile(filePath);
    await opts.store.createNode({
      namespace: config.namespace,
      type: node.type,
      title: node.title,
      body: node.body,
      sources: node.sources,
      authority: node.authority,
      last_confirmed_at: node.last_confirmed_at,
    });
    result.created++;
  }

  // Update modified nodes on remote
  for (const entry of diff.modified) {
    const filePath = join(opts.namespaceRoot, entry.file);
    const node = readNodeFile(filePath);
    await opts.store.updateNode(entry.id, {
      title: node.title,
      body: node.body,
      sources: node.sources,
      last_confirmed_at: node.last_confirmed_at,
    });
    result.updated++;
  }

  // Delete removed nodes from remote
  for (const entry of diff.deleted) {
    await opts.store.deleteNode(entry.id);
    result.deleted++;
  }

  // Update graph.json content hashes and sync timestamp
  const index = readGraphIndex(ikaiDir);
  for (const entry of [...diff.new_nodes, ...diff.modified]) {
    const filePath = join(opts.namespaceRoot, entry.file);
    const hash = computeContentHash(filePath);
    const nodeIdx = index.nodes.findIndex((n) => n.id === entry.id);
    if (nodeIdx >= 0) {
      const nodeEntry = index.nodes[nodeIdx];
      if (nodeEntry) {
        nodeEntry.content_hash = hash;
      }
    }
  }
  writeGraphIndex(ikaiDir, index);

  config.last_synced_at = now;
  writeNamespaceConfig(opts.namespaceRoot, config);

  return result;
}
