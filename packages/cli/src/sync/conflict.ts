import { readNamespaceConfig, findNamespaceRoot } from '../local/namespace-config.js';
import { readGraphIndex } from '../local/graph-index.js';
import { computeLocalDiff } from './diff-engine.js';
import type { Node, StoreResult } from '../schema/types.js';
import { join } from 'path';

export interface ConflictEntry {
  nodeId: string;
  file: string;
  title: string;
  localChange: 'modified' | 'new' | 'deleted';
  remoteUpdatedAt: string;
}

export interface ConflictResult {
  conflicts: ConflictEntry[];
  localOnly: string[];   // node IDs only changed locally
  remoteOnly: string[];  // node IDs only changed remotely
}

/**
 * Compare local diff against remote changes to identify conflicts.
 * A conflict occurs when the same node was modified both locally and remotely
 * since the last sync.
 */
export async function detectConflicts(opts: {
  namespaceRoot: string;
  fetchRemoteNodes: (namespace: string) => Promise<StoreResult<Node[]>>;
}): Promise<ConflictResult> {
  const { namespaceRoot, fetchRemoteNodes } = opts;
  const config = readNamespaceConfig(namespaceRoot);
  const lastSynced = config.last_synced_at;
  const diff = computeLocalDiff(namespaceRoot);

  // Get locally changed node IDs
  const localChangedIds = new Map<string, { file: string; title: string; status: 'modified' | 'new' | 'deleted' }>();
  for (const entry of diff.entries) {
    if (entry.status === 'modified' || entry.status === 'new' || entry.status === 'deleted') {
      localChangedIds.set(entry.id, { file: entry.file, title: entry.title, status: entry.status });
    }
  }

  // Fetch remote nodes updated since last sync
  const remoteResult = await fetchRemoteNodes(config.namespace);
  const remoteNodes = remoteResult.data ?? [];

  const remoteChangedIds = new Map<string, Node>();
  for (const node of remoteNodes) {
    if (!lastSynced || node.updated_at > lastSynced) {
      remoteChangedIds.set(node.id, node);
    }
  }

  const conflicts: ConflictEntry[] = [];
  const localOnly: string[] = [];
  const remoteOnly: string[] = [];

  // Find conflicts: both local and remote changed
  for (const [id, local] of localChangedIds) {
    const remote = remoteChangedIds.get(id);
    if (remote) {
      conflicts.push({
        nodeId: id,
        file: local.file,
        title: local.title,
        localChange: local.status,
        remoteUpdatedAt: remote.updated_at,
      });
    } else {
      localOnly.push(id);
    }
  }

  for (const id of remoteChangedIds.keys()) {
    if (!localChangedIds.has(id)) {
      remoteOnly.push(id);
    }
  }

  return { conflicts, localOnly, remoteOnly };
}
