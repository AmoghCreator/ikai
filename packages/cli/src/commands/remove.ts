import { Command } from 'commander';
import { OutputFormatter } from '../output/formatter.js';
import { requireAuth } from '../auth/token.js';
import { checkAuthority, isWriteAllowed } from '../auth/authority.js';
import { getStore } from '../index.js';
import { program } from '../index.js';

export function registerRemoveCommands(prog: Command): void {
  const remove = prog.command('remove').description('Remove nodes or edges from the knowledge graph');

  // ── remove node ─────────────────────────────────────────────────────────────
  remove
    .command('node <id>')
    .description('Remove a node and all its connected edges')
    .option('--json', 'Output as JSON')
    .action(async (id: string, opts: { json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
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

      // Count connected edges before deletion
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

      fmt.success({
        removed: {
          type: 'node',
          id,
          cascade_removed_edges: cascadeCount,
        },
      });
    });

  // ── remove edge ─────────────────────────────────────────────────────────────
  remove
    .command('edge <id>')
    .description('Remove an edge')
    .option('--json', 'Output as JSON')
    .action(async (id: string, opts: { json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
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

      fmt.success({
        removed: {
          type: 'edge',
          id,
          cascade_removed_edges: 0,
        },
      });
    });
}
