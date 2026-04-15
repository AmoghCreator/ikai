import { Command } from 'commander';
import { requireAuth } from '../auth/token.js';
import { isValidNamespace, namespaceError } from '../schema/validation.js';
import { getStore, createFormatter } from '../index.js';
import { program } from '../index.js';
import { findNamespaceRoot, readGraphIndex } from '../local/index.js';
import { join } from 'path';

export function registerGraphCommand(prog: Command): void {
  prog
    .command('graph')
    .description('Return full node and edge set for visualization. Fetches all accessible namespaces when --namespace is omitted.')
    .option('--namespace <ns>', 'Restrict to a single namespace')
    .option('--filter-type <type>', 'Filter by node type')
    .option('--search <query>', 'Search node titles')
    .option('--json', 'Output as JSON')
    .option('--llm', 'Compact output for LLM context')
    .action(async (opts: {
      namespace?: string;
      filterType?: string;
      search?: string;
      json?: boolean;
      llm?: boolean;
    }) => {
      const fmt = createFormatter(opts);
      requireAuth();

      if (opts.namespace !== undefined && !isValidNamespace(opts.namespace)) {
        fmt.error('VALIDATION_ERROR', namespaceError(opts.namespace));
        return;
      }

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const [nodesResult, edgesResult] = await Promise.all([
        opts.namespace
          ? store.listNodesByNamespace(opts.namespace)
          : store.listAllNodes(),
        opts.namespace
          ? store.listEdgesByNamespace(opts.namespace)
          : store.listAllEdges(),
      ]);

      let nodes = (nodesResult.data ?? []).map((n) => ({
        id: n.id,
        title: n.title,
        type: n.type,
        namespace: n.namespace,
        body: n.body ?? '',
        file: '',
      }));

      // Supplement nodes with file paths from local graph.json
      const nsRoot = findNamespaceRoot();
      if (nsRoot) {
        const index = readGraphIndex(join(nsRoot, '.ikai'));
        const fileMap = new Map(index.nodes.map((n) => [n.id, n.file]));
        for (const node of nodes) {
          node.file = fileMap.get(node.id) ?? '';
        }
      }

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

      const namespaces = [...new Set(nodes.map((n) => n.namespace))].sort();

      fmt.success({
        namespaces,
        nodes,
        edges,
        total_nodes: nodes.length,
        total_edges: edges.length,
      });
    });
}
