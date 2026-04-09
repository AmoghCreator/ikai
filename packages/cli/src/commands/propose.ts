import { Command } from 'commander';
import { OutputFormatter } from '../output/formatter.js';
import { requireAuth } from '../auth/token.js';
import { checkAuthority, isWriteAllowed } from '../auth/authority.js';
import { getStore } from '../index.js';
import { program } from '../index.js';

export function registerProposeCommands(prog: Command): void {
  const propose = prog.command('propose').description('Manage cross-namespace proposals');

  // ── propose edge ─────────────────────────────────────────────────────────────
  propose
    .command('edge')
    .description('Safe cross-namespace edge proposal')
    .requiredOption('--from <id>', 'Source node UUID')
    .requiredOption('--to <federated-id>', 'Target node UUID (from another namespace)')
    .option('--json', 'Output as JSON')
    .action(async (opts: { from: string; to: string; json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      const auth = requireAuth();

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const result = await store.createEdge({
        from_node: opts.from,
        to_node: opts.to,
        type: 'proposes_change_to',
        weight: 1.0,
        authored_by: auth.username,
        namespace: auth.namespace_root + '/proposals',
      });

      if (!result.data) {
        fmt.error(result.error?.code ?? 'UNKNOWN', result.error?.message ?? 'Proposal failed');
        return;
      }

      fmt.success({ proposal_edge_id: result.data.id, from: opts.from, to: opts.to });
    });

  // ── propose accept ───────────────────────────────────────────────────────────
  propose
    .command('accept <proposal-id>')
    .description('Accept a proposal — apply the proposed change to the target namespace')
    .option('--json', 'Output as JSON')
    .action(async (proposalId: string, opts: { json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      const auth = requireAuth();

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      // Get proposal node
      const proposalResult = await store.getNode(proposalId);
      if (!proposalResult.data) {
        fmt.error('NODE_NOT_FOUND', `Proposal node ${proposalId} not found`);
        return;
      }

      // Find the proposes_change_to edge
      const edgesResult = await store.listEdgesFromNode(proposalId);
      const proposeEdge = (edgesResult.data ?? []).find((e) => e.type === 'proposes_change_to');
      if (!proposeEdge) {
        fmt.error('EDGE_NOT_FOUND', 'No proposes_change_to edge found for this proposal');
        return;
      }

      // Re-check write authority to target namespace
      const targetResult = await store.getNode(proposeEdge.to_node);
      if (!targetResult.data) {
        fmt.error('NODE_NOT_FOUND', `Target node ${proposeEdge.to_node} not found`);
        return;
      }

      const tier = await checkAuthority(store, auth.username, targetResult.data.namespace);
      if (!isWriteAllowed(tier)) {
        fmt.error('NAMESPACE_DENIED', `You do not have write access to ${targetResult.data.namespace}`);
        return;
      }

      // Apply proposed change — update proposal node status to ACCEPTED
      await store.updateNode(proposalId, {
        body: proposalResult.data.body?.replace('Status**: OPEN', 'Status**: ACCEPTED') ?? '',
      });

      // Delete the proposes_change_to edge
      await store.deleteEdge(proposeEdge.id);

      await store.appendLog({
        operation: 'propose_accept',
        namespace: targetResult.data.namespace,
        target_id: proposalId,
        actor: auth.username,
        payload: { proposal_id: proposalId, target_node_id: proposeEdge.to_node },
      });

      fmt.success({
        proposal_id: proposalId,
        action: 'accepted',
        applied_node_id: proposeEdge.to_node,
        deleted_edge_id: proposeEdge.id,
      });
    });

  // ── propose reject ───────────────────────────────────────────────────────────
  propose
    .command('reject <proposal-id>')
    .description('Reject a proposal')
    .option('--reason <text>', 'Rejection reason')
    .option('--json', 'Output as JSON')
    .action(async (proposalId: string, opts: { reason?: string; json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      const auth = requireAuth();

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const proposalResult = await store.getNode(proposalId);
      if (!proposalResult.data) {
        fmt.error('NODE_NOT_FOUND', `Proposal node ${proposalId} not found`);
        return;
      }

      const edgesResult = await store.listEdgesFromNode(proposalId);
      const proposeEdge = (edgesResult.data ?? []).find((e) => e.type === 'proposes_change_to');

      // Update proposal node status to REJECTED
      await store.updateNode(proposalId, {
        body: (proposalResult.data.body ?? '').replace('Status**: OPEN', 'Status**: REJECTED')
          + (opts.reason ? `\n\n**Rejection Reason**: ${opts.reason}` : ''),
      });

      let deletedEdgeId = '';
      if (proposeEdge) {
        await store.deleteEdge(proposeEdge.id);
        deletedEdgeId = proposeEdge.id;
      }

      await store.appendLog({
        operation: 'propose_reject',
        namespace: proposalResult.data.namespace,
        target_id: proposalId,
        actor: auth.username,
        payload: { reason: opts.reason ?? '' },
      });

      fmt.success({
        proposal_id: proposalId,
        action: 'rejected',
        reason: opts.reason ?? '',
        deleted_edge_id: deletedEdgeId,
      });
    });
}
