import { Command } from 'commander';
import { requireAuth } from '../auth/token.js';
import { isValidNamespace, namespaceError } from '../schema/validation.js';
import { getStore, createFormatter } from '../index.js';
import { program } from '../index.js';
import { computeBetweenness } from '../analysis/betweenness.js';
import { findArticulationPoints } from '../analysis/articulation.js';
import { computeCloseness } from '../analysis/closeness.js';
import { computeDegreeDistribution } from '../analysis/degree.js';
import { detectCommunities } from '../analysis/community.js';
import { findSCCs } from '../analysis/scc.js';
import { findBridges } from '../analysis/bridges.js';
import { predictLinks } from '../analysis/link-prediction.js';
import { jaccardLinkPrediction, adamicAdarLinkPrediction, contentSimilarityPrediction } from '../analysis/link-metrics.js';
import { computePageRank } from '../analysis/pagerank.js';
import { computeGraphStats } from '../analysis/stats.js';
import { buildAdjacencyList } from '../graph/adjacency.js';
import { connectedComponents } from '../graph/connected-components.js';
import { detectCycles } from '../graph/cycles.js';
import { topoSort } from '../graph/topo-sort.js';

const ALGORITHMS = [
  'stats',
  'pagerank',
  'betweenness',
  'closeness',
  'degree',
  'community',
  'scc',
  'articulation',
  'bridges',
  'cycles',
  'topo',
  'components',
  'link-predict',
  'link-predict-jaccard',
  'link-predict-adamic',
  'link-predict-content',
] as const;

type Algorithm = typeof ALGORITHMS[number];

export function registerAnalyseCommand(prog: Command): void {
  prog
    .command('analyse')
    .description(
      'Run a graph analysis algorithm over a namespace.\n\n' +
      'Algorithms:\n' +
      '  stats             Overall graph statistics (density, components, type distribution)\n' +
      '  pagerank          PageRank importance score per node\n' +
      '  betweenness       Betweenness centrality (Brandes algorithm)\n' +
      '  closeness         Closeness centrality (normalized, handles disconnected graphs)\n' +
      '  degree            Degree distribution and per-node degree stats\n' +
      '  community         Community detection (Louvain modularity maximization)\n' +
      '  scc               Strongly connected components (Tarjan)\n' +
      '  articulation      Articulation points — nodes whose removal disconnects the graph\n' +
      '  bridges           Bridge edges — edges whose removal disconnects the graph\n' +
      '  cycles            Cycle detection (DFS back-edge)\n' +
      '  topo              Topological sort (Kahn\'s algorithm); null if graph has cycles\n' +
      '  components        Connected components on undirected projection\n' +
      '  link-predict      Common-neighbor link prediction (top-k missing edges)\n' +
      '  link-predict-jaccard  Jaccard coefficient link prediction\n' +
      '  link-predict-adamic   Adamic-Adar link prediction\n' +
      '  link-predict-content  Content-based link prediction (word-Jaccard on title+body; finds cross-cluster semantic matches)\n',
    )
    .requiredOption('--namespace <ns>', 'Namespace to analyze')
    .requiredOption('--algo <algorithm>', `Algorithm to run (${ALGORITHMS.join('|')})`)
    .option('--limit <n>', 'Limit results (for ranked outputs)', '20')
    .option('--json', 'Output as JSON')
    .option('--llm', 'Compact output for LLM context')
    .action(async (opts: {
      namespace: string;
      algo: string;
      limit: string;
      json?: boolean;
      llm?: boolean;
    }) => {
      const fmt = createFormatter(opts);
      requireAuth();

      if (!isValidNamespace(opts.namespace)) {
        fmt.error('VALIDATION_ERROR', namespaceError(opts.namespace));
        return;
      }

      if (!(ALGORITHMS as readonly string[]).includes(opts.algo)) {
        fmt.error('VALIDATION_ERROR', `Unknown algorithm: ${opts.algo}. Use one of: ${ALGORITHMS.join(', ')}`);
        return;
      }

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const [nodesResult, edgesResult] = await Promise.all([
        store.listNodesByNamespace(opts.namespace),
        store.listEdgesByNamespace(opts.namespace),
      ]);

      const nodes = nodesResult.data ?? [];
      const edges = edgesResult.data ?? [];
      const limit = parseInt(opts.limit, 10);
      const algo = opts.algo as Algorithm;

      switch (algo) {
        case 'stats': {
          const stats = computeGraphStats(nodes, edges);
          fmt.success({ namespace: opts.namespace, algorithm: algo, result: stats });
          break;
        }

        case 'pagerank': {
          const scores = computePageRank(nodes, edges);
          const ranked = nodes
            .map((n) => ({
              id: n.id,
              title: n.title,
              type: n.type,
              score: parseFloat((scores.get(n.id) ?? 0).toFixed(6)),
            }))
            .sort((a, b) => b.score - a.score)
            .slice(0, limit);
          fmt.success({ namespace: opts.namespace, algorithm: algo, total: nodes.length, result: ranked });
          break;
        }

        case 'betweenness': {
          const scores = computeBetweenness(nodes, edges);
          const ranked = nodes
            .map((n) => ({
              id: n.id,
              title: n.title,
              type: n.type,
              score: parseFloat((scores.get(n.id) ?? 0).toFixed(6)),
            }))
            .sort((a, b) => b.score - a.score)
            .slice(0, limit);
          fmt.success({ namespace: opts.namespace, algorithm: algo, total: nodes.length, result: ranked });
          break;
        }

        case 'closeness': {
          const scores = computeCloseness(nodes, edges);
          const ranked = nodes
            .map((n) => ({
              id: n.id,
              title: n.title,
              type: n.type,
              score: parseFloat((scores.get(n.id) ?? 0).toFixed(6)),
            }))
            .sort((a, b) => b.score - a.score)
            .slice(0, limit);
          fmt.success({ namespace: opts.namespace, algorithm: algo, total: nodes.length, result: ranked });
          break;
        }

        case 'degree': {
          const dist = computeDegreeDistribution(nodes, edges);
          fmt.success({
            namespace: opts.namespace,
            algorithm: algo,
            max_degree: dist.max_degree,
            mean_degree: dist.mean_degree,
            histogram: dist.histogram,
            result: dist.nodes.slice(0, limit),
            total: nodes.length,
          });
          break;
        }

        case 'community': {
          const communityMap = detectCommunities(nodes, edges);
          // Group by community label
          const groups = new Map<string, string[]>();
          for (const [nodeId, label] of communityMap) {
            if (!groups.has(label)) groups.set(label, []);
            groups.get(label)!.push(nodeId);
          }
          const adj = buildAdjacencyList(nodes, edges);
          const communities = [...groups.entries()]
            .map(([label, memberIds]) => ({
              label,
              size: memberIds.length,
              members: memberIds.map((id) => {
                const node = adj.nodeMap.get(id);
                return { id, title: node?.title ?? id, type: node?.type ?? 'unknown' };
              }),
            }))
            .sort((a, b) => b.size - a.size)
            .slice(0, limit);
          fmt.success({ namespace: opts.namespace, algorithm: algo, total_communities: groups.size, result: communities });
          break;
        }

        case 'scc': {
          const sccs = findSCCs(nodes, edges);
          const adj = buildAdjacencyList(nodes, edges);
          const enriched = sccs
            .map((scc) => ({
              size: scc.length,
              is_cycle: scc.length > 1,
              members: scc.map((id) => {
                const node = adj.nodeMap.get(id);
                return { id, title: node?.title ?? id, type: node?.type ?? 'unknown' };
              }),
            }))
            .sort((a, b) => b.size - a.size)
            .slice(0, limit);
          const cyclicCount = sccs.filter((s) => s.length > 1).length;
          fmt.success({ namespace: opts.namespace, algorithm: algo, total_sccs: sccs.length, cyclic_sccs: cyclicCount, result: enriched });
          break;
        }

        case 'articulation': {
          const points = findArticulationPoints(nodes, edges);
          const adj = buildAdjacencyList(nodes, edges);
          const result = [...points].map((id) => {
            const node = adj.nodeMap.get(id);
            return {
              id,
              title: node?.title ?? id,
              type: node?.type ?? 'unknown',
              in_degree: adj.inEdges.get(id)?.length ?? 0,
              out_degree: adj.outEdges.get(id)?.length ?? 0,
            };
          });
          fmt.success({ namespace: opts.namespace, algorithm: algo, total: result.length, result });
          break;
        }

        case 'bridges': {
          const bridges = findBridges(nodes, edges);
          const adj = buildAdjacencyList(nodes, edges);
          const enriched = bridges.map((b) => ({
            ...b,
            from_title: adj.nodeMap.get(b.from_node)?.title ?? b.from_node,
            to_title: adj.nodeMap.get(b.to_node)?.title ?? b.to_node,
          }));
          fmt.success({ namespace: opts.namespace, algorithm: algo, total: enriched.length, result: enriched });
          break;
        }

        case 'cycles': {
          const adj = buildAdjacencyList(nodes, edges);
          const cycles = detectCycles(adj);
          const enriched = cycles.map((cycle) => ({
            length: cycle.length,
            nodes: cycle.map((id) => {
              const node = adj.nodeMap.get(id);
              return { id, title: node?.title ?? id };
            }),
          }));
          fmt.success({ namespace: opts.namespace, algorithm: algo, total: cycles.length, result: enriched.slice(0, limit) });
          break;
        }

        case 'topo': {
          const adj = buildAdjacencyList(nodes, edges);
          const order = topoSort(adj);
          if (!order) {
            fmt.error('CYCLE_DETECTED', 'Graph contains cycles — topological sort is not possible');
            return;
          }
          const result = order.map((id) => {
            const node = adj.nodeMap.get(id);
            return { id, title: node?.title ?? id, type: node?.type ?? 'unknown' };
          });
          fmt.success({ namespace: opts.namespace, algorithm: algo, total: result.length, result });
          break;
        }

        case 'components': {
          const adj = buildAdjacencyList(nodes, edges);
          const comps = connectedComponents(adj);
          const enriched = comps
            .map((comp) => ({
              size: comp.length,
              members: comp.map((id) => {
                const node = adj.nodeMap.get(id);
                return { id, title: node?.title ?? id, type: node?.type ?? 'unknown' };
              }),
            }))
            .slice(0, limit);
          fmt.success({ namespace: opts.namespace, algorithm: algo, total_components: comps.length, result: enriched });
          break;
        }

        case 'link-predict': {
          const predictions = predictLinks(nodes, edges, limit);
          const adj = buildAdjacencyList(nodes, edges);
          const enriched = predictions.map((p) => ({
            from_id: p.from,
            from_title: adj.nodeMap.get(p.from)?.title ?? p.from,
            to_id: p.to,
            to_title: adj.nodeMap.get(p.to)?.title ?? p.to,
            common_neighbor_count: p.score,
            common_neighbors: p.commonNeighbors.map((id) => adj.nodeMap.get(id)?.title ?? id),
          }));
          fmt.success({ namespace: opts.namespace, algorithm: algo, method: 'common-neighbors', result: enriched });
          break;
        }

        case 'link-predict-jaccard': {
          const predictions = jaccardLinkPrediction(nodes, edges, limit);
          const adj = buildAdjacencyList(nodes, edges);
          const enriched = predictions.map((p) => ({
            from_id: p.from,
            from_title: adj.nodeMap.get(p.from)?.title ?? p.from,
            to_id: p.to,
            to_title: adj.nodeMap.get(p.to)?.title ?? p.to,
            jaccard_score: p.score,
            common_neighbors: p.common_neighbors,
            union_neighbors: p.union_neighbors,
          }));
          fmt.success({ namespace: opts.namespace, algorithm: algo, method: 'jaccard', result: enriched });
          break;
        }

        case 'link-predict-adamic': {
          const predictions = adamicAdarLinkPrediction(nodes, edges, limit);
          const adj = buildAdjacencyList(nodes, edges);
          const enriched = predictions.map((p) => ({
            from_id: p.from,
            from_title: adj.nodeMap.get(p.from)?.title ?? p.from,
            to_id: p.to,
            to_title: adj.nodeMap.get(p.to)?.title ?? p.to,
            adamic_adar_score: p.score,
            common_neighbors: p.common_neighbors.map((id) => adj.nodeMap.get(id)?.title ?? id),
          }));
          fmt.success({ namespace: opts.namespace, algorithm: algo, method: 'adamic-adar', result: enriched });
          break;
        }

        case 'link-predict-content': {
          const predictions = contentSimilarityPrediction(nodes, edges, limit);
          fmt.success({ namespace: opts.namespace, algorithm: algo, method: 'content-similarity', result: predictions });
          break;
        }
      }
    });
}
