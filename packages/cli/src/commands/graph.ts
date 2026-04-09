import { Command } from 'commander';
import { OutputFormatter } from '../output/formatter.js';
import { requireAuth } from '../auth/token.js';
import { isValidNamespace } from '../schema/validation.js';
import { getStore } from '../index.js';
import { program } from '../index.js';

export function registerGraphCommand(prog: Command): void {
  prog
    .command('graph')
    .description('Return full node and edge set for a namespace (for visualization)')
    .requiredOption('--namespace <ns>', 'Namespace to export')
    .option('--filter-type <type>', 'Filter by node type')
    .option('--search <query>', 'Search node titles')
    .option('--json', 'Output as JSON')
    .action(async (opts: {
      namespace: string;
      filterType?: string;
      search?: string;
      json?: boolean;
    }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      requireAuth();

      if (!isValidNamespace(opts.namespace)) {
        fmt.error('VALIDATION_ERROR', `Invalid namespace: ${opts.namespace}`);
        return;
      }

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const [nodesResult, edgesResult] = await Promise.all([
        store.listNodesByNamespace(opts.namespace),
        store.listEdgesByNamespace(opts.namespace),
      ]);

      let nodes = (nodesResult.data ?? []).map((n) => ({
        id: n.id,
        title: n.title,
        type: n.type,
        namespace: n.namespace,
        confidence: n.confidence,
        body: n.body ?? '',
      }));

      if (opts.filterType) {
        nodes = nodes.filter((n) => n.type === opts.filterType);
      }
      if (opts.search) {
        const q = opts.search.toLowerCase();
        nodes = nodes.filter((n) => n.title.toLowerCase().includes(q));
      }

      const nodeIds = new Set(nodes.map((n) => n.id));
      const edges = (edgesResult.data ?? [])
        .filter((e) => nodeIds.has(e.from_node) && nodeIds.has(e.to_node))
        .map((e) => ({ id: e.id, from: e.from_node, to: e.to_node, type: e.type, weight: e.weight }));

      fmt.success({
        namespace: opts.namespace,
        nodes,
        edges,
        total_nodes: nodes.length,
        total_edges: edges.length,
      });
    });
}
