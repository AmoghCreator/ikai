import { Command } from 'commander';
import { unlinkSync } from 'fs';
import { join } from 'path';
import { OutputFormatter } from '../output/formatter.js';
import { requireAuth } from '../auth/token.js';
import { resolveIdentity } from '../auth/identity.js';
import { checkAuthority, isWriteAllowed } from '../auth/authority.js';
import { getStore } from '../index.js';
import { program } from '../index.js';
import {
  findNamespaceRoot,
  readGraphIndex,
  writeGraphIndex,
  removeNodeEntry,
  removeEdgeEntry,
  readNodeFile,
  writeNodeFile,
  computeContentHash,
} from '../local/index.js';

export function registerRemoveCommands(prog: Command): void {
  const remove = prog.command('remove').description('Remove nodes or edges from the knowledge graph');

  // ── remove node ─────────────────────────────────────────────────────────────
  remove
    .command('node <id>')
    .description('Remove a node and all its connected edges')
    .option('--json', 'Output as JSON')
    .action(async (id: string, opts: { json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);

      // Try local-first
      const nsRoot = findNamespaceRoot();
      if (nsRoot) {
        const ikaiDir = join(nsRoot, '.ikai');
        const index = readGraphIndex(ikaiDir);
        const entry = index.nodes.find((n) => n.id === id);
        if (!entry) {
          fmt.error('NODE_NOT_FOUND', `Node ${id} not found in local graph`);
          return;
        }

        // Count connected edges
        const cascadeCount = index.edges.filter((e) => e.from === id || e.to === id).length;

        // Remove edges referencing this node from other node files' frontmatter
        for (const otherNode of index.nodes) {
          if (otherNode.id === id) continue;
          const otherPath = join(nsRoot, otherNode.file);
          try {
            const other = readNodeFile(otherPath);
            const before = other.edges.length;
            other.edges = other.edges.filter((e) => e.to !== id && e.from !== id);
            if (other.edges.length !== before) {
              other.updated_at = new Date().toISOString();
              writeNodeFile(otherPath, other);
              // Update hash
              const hash = computeContentHash(otherPath);
              const idx = index.nodes.findIndex((n) => n.id === otherNode.id);
              if (idx >= 0) {
                const entry = index.nodes[idx];
                if (entry) {
                  entry.content_hash = hash;
                  entry.updated_at = other.updated_at;
                }
              }
            }
          } catch {
            // skip files that can't be read
          }
        }

        // Delete the node file
        try {
          unlinkSync(join(nsRoot, entry.file));
        } catch {
          // already gone
        }

        // Remove from graph.json
        removeNodeEntry(index, id);
        writeGraphIndex(ikaiDir, index);

        fmt.success({ removed: { type: 'node', id, cascade_removed_edges: cascadeCount } });
        return;
      }

      // Fallback: cloud store
      const auth = requireAuth();
      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const nodeResult = await store.getNode(id);
      if (!nodeResult.data) {
        fmt.error('NODE_NOT_FOUND', `Node ${id} not found`);
        return;
      }

      const tier = await checkAuthority(store, auth.username, nodeResult.data.namespace);
      if (!isWriteAllowed(tier)) {
        fmt.error('NAMESPACE_DENIED', `No write access to namespace ${nodeResult.data.namespace}`);
        return;
      }

      const edgesFrom = await store.listEdgesFromNode(id);
      const edgesTo = await store.listEdgesToNode(id);
      const cascadeCount = (edgesFrom.data?.length ?? 0) + (edgesTo.data?.length ?? 0);

      const result = await store.deleteNode(id);
      if (!result.data) {
        fmt.error(result.error?.code ?? 'UNKNOWN', result.error?.message ?? 'Unknown error');
        return;
      }

      await store.appendLog({
        operation: 'remove_node',
        namespace: nodeResult.data.namespace,
        target_id: id,
        actor: auth.username,
        payload: { cascade_removed_edges: cascadeCount },
      });

      fmt.success({ removed: { type: 'node', id, cascade_removed_edges: cascadeCount } });
    });

  // ── remove edge ─────────────────────────────────────────────────────────────
  remove
    .command('edge <id>')
    .description('Remove an edge')
    .option('--json', 'Output as JSON')
    .action(async (id: string, opts: { json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);

      // Try local-first
      const nsRoot = findNamespaceRoot();
      if (nsRoot) {
        const ikaiDir = join(nsRoot, '.ikai');
        const index = readGraphIndex(ikaiDir);
        const edgeEntry = index.edges.find((e) => e.id === id);
        if (!edgeEntry) {
          fmt.error('EDGE_NOT_FOUND', `Edge ${id} not found in local graph`);
          return;
        }

        // Remove from the source node's frontmatter
        const fromEntry = index.nodes.find((n) => n.id === edgeEntry.from);
        if (fromEntry) {
          const filePath = join(nsRoot, fromEntry.file);
          try {
            const node = readNodeFile(filePath);
            node.edges = node.edges.filter(
              (e) => !(e.to === edgeEntry.to && e.type === edgeEntry.type),
            );
            node.updated_at = new Date().toISOString();
            writeNodeFile(filePath, node);
          } catch {
            // skip
          }
        }

        removeEdgeEntry(index, id);
        writeGraphIndex(ikaiDir, index);

        fmt.success({ removed: { type: 'edge', id, cascade_removed_edges: 0 } });
        return;
      }

      // Fallback: cloud store
      const auth = requireAuth();
      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const edgeResult = await store.getEdge(id);
      if (!edgeResult.data) {
        fmt.error('EDGE_NOT_FOUND', `Edge ${id} not found`);
        return;
      }

      const tier = await checkAuthority(store, auth.username, edgeResult.data.namespace);
      if (!isWriteAllowed(tier)) {
        fmt.error('NAMESPACE_DENIED', `No write access to namespace ${edgeResult.data.namespace}`);
        return;
      }

      const result = await store.deleteEdge(id);
      if (!result.data) {
        fmt.error(result.error?.code ?? 'UNKNOWN', result.error?.message ?? 'Unknown error');
        return;
      }

      await store.appendLog({
        operation: 'remove_edge',
        namespace: edgeResult.data.namespace,
        target_id: id,
        actor: auth.username,
        payload: {},
      });

      fmt.success({ removed: { type: 'edge', id, cascade_removed_edges: 0 } });
    });
}
