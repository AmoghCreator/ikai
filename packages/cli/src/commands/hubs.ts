import { Command } from 'commander';
import { requireAuth } from '../auth/token.js';
import { isValidNamespace, namespaceError } from '../schema/validation.js';
import { buildAdjacencyList } from '../graph/adjacency.js';
import { getStore, createFormatter } from '../index.js';
import { program } from '../index.js';

export function registerHubsCommand(prog: Command): void {
  prog
    .command('hubs')
    .description('Top nodes by degree centrality and PageRank in a namespace')
    .requiredOption('--namespace <ns>', 'Namespace to analyze')
    .option('--limit <n>', 'Number of hubs to return', '20')
    .option('--remote', 'Query remote store directly')
    .option('--json', 'Output as JSON')
    .option('--llm', 'Compact output for LLM context')
    .action(async (opts: { namespace: string; limit: string; remote?: boolean; json?: boolean; llm?: boolean }) => {
      const fmt = createFormatter(opts);
      requireAuth();

      if (!isValidNamespace(opts.namespace)) {
        fmt.error('VALIDATION_ERROR', namespaceError(opts.namespace));
        return;
      }

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }
      if (opts.remote && !store.isOnline) {
        fmt.error('OFFLINE', 'Remote store is not reachable');
        return;
      }

      const [nodesResult, edgesResult] = await Promise.all([
        store.listNodesByNamespace(opts.namespace),
        store.listEdgesByNamespace(opts.namespace),
      ]);

      const nodes = nodesResult.data ?? [];
      const edges = edgesResult.data ?? [];
      const adj = buildAdjacencyList(nodes, edges);

      // Simple PageRank (10 iterations)
      const n = nodes.length;
      if (n === 0) {
        fmt.success({ namespace: opts.namespace, hubs: [] });
        return;
      }

      const damping = 0.85;
      let scores = new Map<string, number>(nodes.map((node) => [node.id, 1 / n]));

      for (let iter = 0; iter < 10; iter++) {
        const newScores = new Map<string, number>();
        for (const node of nodes) {
          let score = (1 - damping) / n;
          const inEdges = adj.inEdges.get(node.id) ?? [];
          for (const edge of inEdges) {
            const fromDegree = (adj.outEdges.get(edge.from_node)?.length ?? 1);
            score += damping * (scores.get(edge.from_node) ?? 0) / fromDegree;
          }
          newScores.set(node.id, score);
        }
        scores = newScores;
      }

      const limit = parseInt(opts.limit, 10);
      const hubs = nodes
        .map((node) => ({
          id: node.id,
          title: node.title,
          score: parseFloat((scores.get(node.id) ?? 0).toFixed(4)),
          in_degree: adj.inEdges.get(node.id)?.length ?? 0,
          out_degree: adj.outEdges.get(node.id)?.length ?? 0,
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);

      fmt.success({ namespace: opts.namespace, hubs });
    });
}
