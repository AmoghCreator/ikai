import { readNamespaceConfig, writeNamespaceConfig, findNamespaceRoot } from '../local/namespace-config.js';
import { readGraphIndex, writeGraphIndex, upsertNodeEntry, removeNodeEntry, addEdgeEntry } from '../local/graph-index.js';
import { writeNodeFile, resolveNodeFilename, computeContentHash } from '../local/node-file.js';
import { detectConflicts, type ConflictEntry } from './conflict.js';
import type { Node, Edge, StoreResult } from '../schema/types.js';
import { join, relative } from 'path';
import { unlinkSync, existsSync } from 'fs';

export interface PullResult {
  applied: number;
  created: number;
  updated: number;
  deleted: number;
  conflicts: ConflictEntry[];
  forced: boolean;
}

export async function pullFromRemote(opts: {
  namespaceRoot: string;
  fetchRemoteNodes: (namespace: string) => Promise<StoreResult<Node[]>>;
  fetchRemoteEdges: (namespace: string) => Promise<StoreResult<Edge[]>>;
  force?: boolean;
  dryRun?: boolean;
}): Promise<PullResult> {
  const { namespaceRoot, fetchRemoteNodes, fetchRemoteEdges, force, dryRun } = opts;
  const config = readNamespaceConfig(namespaceRoot);
  const nodesDir = join(namespaceRoot, 'nodes');

  // Detect conflicts
  const conflictResult = await detectConflicts({
    namespaceRoot,
    fetchRemoteNodes,
  });

  // If there are conflicts and not forcing, halt
  if (conflictResult.conflicts.length > 0 && !force) {
    return {
      applied: 0,
      created: 0,
      updated: 0,
      deleted: 0,
      conflicts: conflictResult.conflicts,
      forced: false,
    };
  }

  if (dryRun) {
    const remoteResult = await fetchRemoteNodes(config.namespace);
    const remoteNodes = remoteResult.data ?? [];
    const index = readGraphIndex(join(namespaceRoot, '.ikai'));
    const existingIds = new Set(index.nodes.map((n) => n.id));
    let created = 0;
    let updated = 0;
    for (const node of remoteNodes) {
      if (!config.last_synced_at || node.updated_at > config.last_synced_at) {
        if (existingIds.has(node.id)) updated++;
        else created++;
      }
    }
    return {
      applied: created + updated,
      created,
      updated,
      deleted: 0,
      conflicts: conflictResult.conflicts,
      forced: !!force,
    };
  }

  // Fetch all remote data
  const remoteNodesResult = await fetchRemoteNodes(config.namespace);
  const remoteEdgesResult = await fetchRemoteEdges(config.namespace);
  const remoteNodes = remoteNodesResult.data ?? [];
  const remoteEdges = remoteEdgesResult.data ?? [];

  const index = readGraphIndex(join(namespaceRoot, '.ikai'));
  const existingIds = new Set(index.nodes.map((n) => n.id));
  const conflictIds = new Set(conflictResult.conflicts.map((c) => c.nodeId));

  let created = 0;
  let updated = 0;
  let deleted = 0;

  // Apply remote node changes
  for (const node of remoteNodes) {
    // Skip if not changed since last sync (unless first pull)
    if (config.last_synced_at && node.updated_at <= config.last_synced_at) continue;

    // Skip conflicts unless forcing
    if (conflictIds.has(node.id) && !force) continue;

    // Build edges for this node
    const nodeEdges = remoteEdges
      .filter((e) => e.from_node === node.id)
      .map((e) => ({ to: e.to_node, type: e.type, weight: e.weight }));

    const filename = resolveNodeFilename(node.title, nodesDir, undefined);
    const filePath = join(nodesDir, filename);
    const relPath = `nodes/${filename}`;

    writeNodeFile(filePath, {
      id: node.id,
      type: node.type,
      namespace: config.namespace,
      authority: node.authority,
      sources: node.sources,
      edges: nodeEdges.map((e) => ({ to: e.to, type: e.type as import('../schema/types.js').EdgeType, weight: e.weight })),
      last_confirmed_at: node.last_confirmed_at,
      created_at: node.created_at,
      updated_at: node.updated_at,
      title: node.title,
      body: node.body ?? '',
      filePath,
    });

    const contentHash = computeContentHash(filePath);

    upsertNodeEntry(index, {
      id: node.id,
      title: node.title,
      type: node.type,
      file: relPath,
      body: node.body ?? '',
      content_hash: contentHash,
      sources: node.sources,
      authority: node.authority,
      last_confirmed_at: node.last_confirmed_at,
      created_at: node.created_at,
      updated_at: node.updated_at,
    });

    if (existingIds.has(node.id)) updated++;
    else created++;
  }

  // Sync edges to graph.json
  // Clear edges and rebuild from remote
  index.edges = [];
  for (const edge of remoteEdges) {
    addEdgeEntry(index, {
      id: edge.id,
      from: edge.from_node,
      to: edge.to_node,
      type: edge.type,
      weight: edge.weight,
    });
  }

  index.generated_at = new Date().toISOString();
  writeGraphIndex(join(namespaceRoot, '.ikai'), index);

  // Update config with last synced time
  config.last_synced_at = new Date().toISOString();
  writeNamespaceConfig(namespaceRoot, config);

  return {
    applied: created + updated + deleted,
    created,
    updated,
    deleted,
    conflicts: force ? conflictResult.conflicts : [],
    forced: !!force,
  };
}
