import { Command } from 'commander';
import { OutputFormatter } from '../output/formatter.js';
import { requireAuth } from '../auth/token.js';
import { buildAdjacencyList } from '../graph/adjacency.js';
import { detectCycles } from '../graph/cycles.js';
import { detectOrphans } from '../lint/orphans.js';
import { detectStaleNodes } from '../lint/stale.js';
import { detectMissingBacklinks } from '../lint/backlinks.js';
import { getStore } from '../index.js';
import { program } from '../index.js';

export function registerLintCommand(prog: Command): void {
  prog
    .command('lint')
    .description('Health-check the knowledge graph')
    .option('--namespace <ns>', 'Namespace to lint')
    .option('--suggest', 'Include suggested questions in output')
    .option('--show-proposals', 'Include open proposal nodes in output')
    .option('--json', 'Output as JSON')
    .action(async (opts: {
      namespace?: string;
      suggest?: boolean;
      showProposals?: boolean;
      json?: boolean;
    }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      const auth = requireAuth();

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const namespace = opts.namespace ?? auth.namespace_root + '/default';

      const [nodesResult, edgesResult] = await Promise.all([
        store.listNodesByNamespace(namespace),
        store.listEdgesByNamespace(namespace),
      ]);

      const nodes = nodesResult.data ?? [];
      const edges = edgesResult.data ?? [];
      const adj = buildAdjacencyList(nodes, edges);

      // Run all lint checks
      const orphans = detectOrphans(adj);
      const cycles = detectCycles(adj);
      const stale = detectStaleNodes(nodes);
      const missingBacklinks = detectMissingBacklinks(edges);

      // Contradictions: find edges of type 'contradicts'
      const contradictions = edges
        .filter((e) => e.type === 'contradicts')
        .map((e) => ({ type: 'contradiction' as const, edge_id: e.id, from: e.from_node, to: e.to_node }));

      // Build issues array per contract
      const issues: Array<Record<string, unknown>> = [
        ...orphans.map((o) => ({ type: 'orphan', node_id: o.node_id, title: o.title, suggestion: o.suggestion })),
        ...stale.map((s) => ({ type: 'stale', node_id: s.node_id, confidence: s.confidence, days_since_update: s.days_since_update })),
        ...cycles.map((c) => ({ type: 'cycle', nodes: c, severity: 'critical' })),
        ...contradictions,
        ...missingBacklinks.map((m) => ({ type: 'missing_backlink', from: m.from, to: m.to, suggested_type: m.suggested_type })),
      ];

      const summary = {
        orphans: orphans.length,
        stale: stale.length,
        cycles: cycles.length,
        contradictions: contradictions.length,
        missing_backlinks: missingBacklinks.length,
      };

      const result: Record<string, unknown> = { issues, summary };

      if (opts.suggest) {
        // Suggest questions for stale nodes
        result['suggested_questions'] = stale.slice(0, 5).map((s) => {
          const node = nodes.find((n) => n.id === s.node_id);
          return node ? `Is "${node.title}" still accurate? Confidence has decayed to ${s.confidence}.` : '';
        }).filter(Boolean);
      }

      if (opts.showProposals) {
        const proposalNodes = nodes.filter((n) =>
          n.title.startsWith('Proposal:') && n.body?.includes('Status**: OPEN'),
        );
        result['open_proposals'] = proposalNodes.map((n) => ({ id: n.id, title: n.title, namespace: n.namespace }));
      }

      fmt.success(result);
    });
}
