import { Command } from 'commander';
import { OutputFormatter } from '../output/formatter.js';
import { requireAuth } from '../auth/token.js';
import { checkAuthority, isWriteAllowed } from '../auth/authority.js';
import { createProposal } from '../auth/proposals.js';
import { isValidNamespace, isValidConfidence, isValidUuid } from '../schema/validation.js';
import type { NodeType } from '../schema/types.js';
import { getStore } from '../index.js';
import { program } from '../index.js';

export function registerAddCommands(prog: Command): void {
  const add = prog.command('add').description('Add nodes or edges to the knowledge graph');

  // ── add node ────────────────────────────────────────────────────────────────
  add
    .command('node')
    .description('Create a single knowledge node')
    .requiredOption('--title <title>', 'Node title')
    .requiredOption('--type <type>', 'Node type: concept|entity|claim|source|question|synthesis')
    .requiredOption('--namespace <ns>', 'Target namespace (e.g. @alice/research)')
    .option('--body <md>', 'Markdown body content')
    .option('--confidence <float>', 'Confidence score [0.0–1.0]', '1.0')
    .option('--json', 'Output as JSON')
    .action(async (opts: {
      title: string;
      type: string;
      namespace: string;
      body?: string;
      confidence: string;
      json?: boolean;
    }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      const auth = requireAuth();

      if (!isValidNamespace(opts.namespace)) {
        fmt.error('VALIDATION_ERROR', `Invalid namespace format: ${opts.namespace}. Use @username/project`);
        return;
      }
      const validTypes: NodeType[] = ['concept', 'entity', 'claim', 'source', 'question', 'synthesis'];
      if (!validTypes.includes(opts.type as NodeType)) {
        fmt.error('VALIDATION_ERROR', `Invalid type: ${opts.type}. Valid: ${validTypes.join('|')}`);
        return;
      }
      const confidence = parseFloat(opts.confidence);
      if (!isValidConfidence(confidence)) {
        fmt.error('VALIDATION_ERROR', 'Confidence must be between 0.0 and 1.0');
        return;
      }
      if (!opts.title.trim()) {
        fmt.error('VALIDATION_ERROR', 'Title must be non-empty');
        return;
      }

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const tier = await checkAuthority(store, auth.username, opts.namespace);
      if (!isWriteAllowed(tier)) {
        // For DENIED: no write at all
        if (tier === 'DENIED') {
          fmt.error('NAMESPACE_DENIED', `No access to namespace ${opts.namespace}`);
          return;
        }
        // READ_ONLY: create proposal
        const now = new Date().toISOString();
        const proposal = await createProposal(
          store,
          auth.username,
          auth.namespace_root + '/proposals',
          opts.namespace,
          { title: opts.title, type: opts.type as NodeType, body: opts.body ?? null },
          `Add node "${opts.title}"`,
        );
        fmt.success({ status: 'ok', proposal_created: true, ...proposal });
        return;
      }

      const now = new Date().toISOString();
      const result = await store.createNode({
        namespace: opts.namespace,
        type: opts.type as NodeType,
        title: opts.title.trim(),
        body: opts.body ?? null,
        sources: [],
        confidence,
        authority: auth.username,
        last_confirmed_at: now,
      });

      if (!result.data) {
        fmt.error(result.error?.code ?? 'UNKNOWN', result.error?.message ?? 'Unknown error');
        return;
      }

      await store.appendLog({
        operation: 'add_node',
        namespace: opts.namespace,
        target_id: result.data.id,
        actor: auth.username,
        payload: { title: opts.title, type: opts.type },
      });

      fmt.success({
        node: {
          id: result.data.id,
          namespace: result.data.namespace,
          type: result.data.type,
          title: result.data.title,
        },
      });
    });

  // ── add edge ────────────────────────────────────────────────────────────────
  add
    .command('edge')
    .description('Create a typed relationship between two nodes')
    .requiredOption('--from <id>', 'Source node UUID')
    .requiredOption('--to <id>', 'Target node UUID')
    .requiredOption('--type <type>', 'Edge type: contradicts|supports|defines|extends|derived_from|mentions|proposes_change_to')
    .option('--weight <float>', 'Relationship strength [0.0–1.0]', '0.5')
    .option('--json', 'Output as JSON')
    .action(async (opts: {
      from: string;
      to: string;
      type: string;
      weight: string;
      json?: boolean;
    }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      const auth = requireAuth();

      if (!isValidUuid(opts.from)) {
        fmt.error('VALIDATION_ERROR', `Invalid from node ID: ${opts.from}`);
        return;
      }
      if (!isValidUuid(opts.to)) {
        fmt.error('VALIDATION_ERROR', `Invalid to node ID: ${opts.to}`);
        return;
      }
      if (opts.from === opts.to) {
        fmt.error('SELF_LOOP', 'Cannot create self-loop edges');
        return;
      }

      const weight = parseFloat(opts.weight);
      if (weight < 0 || weight > 1) {
        fmt.error('VALIDATION_ERROR', 'Weight must be between 0.0 and 1.0');
        return;
      }

      const validEdgeTypes = ['contradicts', 'supports', 'defines', 'extends', 'derived_from', 'mentions', 'proposes_change_to'];
      if (!validEdgeTypes.includes(opts.type)) {
        fmt.error('VALIDATION_ERROR', `Invalid edge type: ${opts.type}`);
        return;
      }

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      // Check that from and to nodes exist, get their namespaces
      const fromNode = await store.getNode(opts.from);
      if (!fromNode.data) {
        fmt.error('NODE_NOT_FOUND', `Source node ${opts.from} not found`);
        return;
      }

      const tier = await checkAuthority(store, auth.username, fromNode.data.namespace);
      if (!isWriteAllowed(tier)) {
        fmt.error('NAMESPACE_DENIED', `No write access to namespace ${fromNode.data.namespace}`);
        return;
      }

      const result = await store.createEdge({
        from_node: opts.from,
        to_node: opts.to,
        type: opts.type as import('../schema/types.js').EdgeType,
        weight,
        authored_by: auth.username,
        namespace: fromNode.data.namespace,
      });

      if (!result.data) {
        fmt.error(result.error?.code ?? 'UNKNOWN', result.error?.message ?? 'Unknown error');
        return;
      }

      // If edge type is supports or derived_from, update last_confirmed_at on target node — T027
      if (opts.type === 'supports' || opts.type === 'derived_from') {
        await store.updateNode(opts.to, { last_confirmed_at: new Date().toISOString() });
      }

      await store.appendLog({
        operation: 'add_edge',
        namespace: fromNode.data.namespace,
        target_id: result.data.id,
        actor: auth.username,
        payload: { from: opts.from, to: opts.to, type: opts.type },
      });

      fmt.success({
        edge: {
          id: result.data.id,
          from: result.data.from_node,
          to: result.data.to_node,
          type: result.data.type,
        },
      });
    });
}
