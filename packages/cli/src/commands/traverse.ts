import { Command } from 'commander';
import { OutputFormatter } from '../output/formatter.js';
import { requireAuth } from '../auth/token.js';
import { buildAdjacencyList } from '../graph/adjacency.js';
import { bfs } from '../graph/bfs.js';
import { dfs } from '../graph/dfs.js';
import { khop } from '../graph/khop.js';
import { shortestPath } from '../graph/shortest-path.js';
import { dijkstra } from '../graph/dijkstra.js';
import { allSimplePaths } from '../graph/all-paths.js';
import { lowestCommonAncestors } from '../graph/lca.js';
import { reachability } from '../graph/reachability.js';
import { getStore } from '../index.js';
import { program } from '../index.js';

export function registerTraverseCommands(prog: Command): void {
  // ── traverse ────────────────────────────────────────────────────────────────
  prog
    .command('traverse <node-id>')
    .description(
      'Run a graph traversal algorithm from a node\n\n' +
      'Algorithms:\n' +
      '  bfs            Breadth-first search (--depth, --direction)\n' +
      '  dfs            Depth-first search (--depth, --direction)\n' +
      '  khop           K-hop expansion frontier (--k, bidirectional)\n' +
      '  shortest-path  Unweighted shortest path via bidirectional BFS (--to required)\n' +
      '  dijkstra       Weighted shortest path using edge weights inverted as cost (--to, --direction)\n' +
      '  all-paths      All simple paths up to --depth hops, up to --limit paths (--to required)\n' +
      '  lca            Lowest common ancestors of two nodes via inbound BFS (--to required)\n' +
      '  reachable      Check if target node is reachable (--to required)\n',
    )
    .requiredOption('--algo <algo>', 'Algorithm: bfs|dfs|khop|shortest-path|dijkstra|all-paths|lca|reachable')
    .option('--depth <n>', 'Max traversal depth / path length', '3')
    .option('--direction <dir>', 'Direction: inbound|outbound|both', 'both')
    .option('--k <n>', 'Hop count for khop', '2')
    .option('--to <node-id>', 'Target node (required for shortest-path, dijkstra, all-paths, lca, reachable)')
    .option('--limit <n>', 'Max paths to return for all-paths', '10')
    .option('--namespace <ns>', 'Namespace to traverse')
    .option('--remote', 'Query remote store directly instead of local data')
    .option('--json', 'Output as JSON')
    .action(async (nodeId: string, opts: {
      algo: string;
      depth: string;
      direction: string;
      k: string;
      to?: string;
      limit: string;
      namespace?: string;
      remote?: boolean;
      json?: boolean;
    }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      requireAuth();

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }
      if (opts.remote && !store.isOnline) {
        fmt.error('OFFLINE', 'Remote store is not reachable');
        return;
      }

      const nodeResult = await store.getNode(nodeId);
      if (!nodeResult.data) {
        fmt.error('NODE_NOT_FOUND', `Node ${nodeId} not found`);
        return;
      }

      const namespace = opts.namespace ?? nodeResult.data.namespace;
      const [nodesResult, edgesResult] = await Promise.all([
        store.listNodesByNamespace(namespace),
        store.listEdgesByNamespace(namespace),
      ]);

      const nodes = nodesResult.data ?? [];
      const edges = edgesResult.data ?? [];
      const adj = buildAdjacencyList(nodes, edges);

      const depth = parseInt(opts.depth, 10);
      const dir = opts.direction as 'inbound' | 'outbound' | 'both';
      let result: { nodes: unknown[]; edges: unknown[] } = { nodes: [], edges: [] };

      switch (opts.algo) {
        case 'bfs':
          result = bfs(adj, nodeId, depth, dir);
          break;
        case 'dfs':
          result = dfs(adj, nodeId, depth, dir);
          break;
        case 'khop':
          result = khop(adj, nodeId, parseInt(opts.k, 10));
          break;
        case 'shortest-path': {
          if (!opts.to) {
            fmt.error('VALIDATION_ERROR', '--to is required for shortest-path algorithm');
            return;
          }
          const sp = shortestPath(adj, nodeId, opts.to);
          if (!sp) {
            fmt.error('NODE_NOT_FOUND', `No path found between ${nodeId} and ${opts.to}`);
            return;
          }
          result = sp;
          break;
        }
        case 'dijkstra': {
          if (!opts.to) {
            fmt.error('VALIDATION_ERROR', '--to is required for dijkstra algorithm');
            return;
          }
          const dp = dijkstra(adj, nodeId, opts.to, dir);
          if (!dp) {
            fmt.error('NODE_NOT_FOUND', `No path found between ${nodeId} and ${opts.to}`);
            return;
          }
          fmt.success({
            algorithm: opts.algo,
            origin: nodeId,
            target: opts.to,
            total_weight: dp.total_weight,
            nodes: dp.nodes,
            edges: dp.edges,
            total_nodes: dp.nodes.length,
            total_edges: dp.edges.length,
          });
          return;
        }
        case 'all-paths': {
          if (!opts.to) {
            fmt.error('VALIDATION_ERROR', '--to is required for all-paths algorithm');
            return;
          }
          const maxPaths = parseInt(opts.limit ?? '10', 10);
          const paths = allSimplePaths(adj, nodeId, opts.to, depth, maxPaths, dir);
          fmt.success({
            algorithm: opts.algo,
            origin: nodeId,
            target: opts.to,
            depth,
            total_paths: paths.length,
            paths: paths.map((p, i) => ({
              path_index: i,
              total_weight: p.total_weight,
              nodes: p.nodes,
              edges: p.edges,
            })),
          });
          return;
        }
        case 'lca': {
          if (!opts.to) {
            fmt.error('VALIDATION_ERROR', '--to is required for lca algorithm');
            return;
          }
          const lcas = lowestCommonAncestors(adj, nodeId, opts.to);
          fmt.success({
            algorithm: opts.algo,
            node_a: nodeId,
            node_b: opts.to,
            total_lcas: lcas.length,
            ancestors: lcas,
          });
          return;
        }
        case 'reachable': {
          if (!opts.to) {
            fmt.error('VALIDATION_ERROR', '--to is required for reachable algorithm');
            return;
          }
          const r = reachability(adj, nodeId, opts.to, dir);
          fmt.success({
            algorithm: opts.algo,
            from: nodeId,
            to: opts.to,
            reachable: r.reachable,
            distance: r.distance,
            path: r.path,
          });
          return;
        }
        default:
          fmt.error('VALIDATION_ERROR', `Unknown algorithm: ${opts.algo}. Use bfs|dfs|khop|shortest-path|dijkstra|all-paths|lca|reachable`);
          return;
      }

      fmt.success({
        algorithm: opts.algo,
        origin: nodeId,
        depth,
        nodes: result.nodes,
        edges: result.edges,
        total_nodes: result.nodes.length,
        total_edges: result.edges.length,
      });
    });

  // ── parents ─────────────────────────────────────────────────────────────────
  prog
    .command('parents <node-id>')
    .description('Get all parent nodes (incoming edges)')
    .option('--json', 'Output as JSON')
    .action(async (nodeId: string, opts: { json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      requireAuth();

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const edgesResult = await store.listEdgesToNode(nodeId);
      const edges = edgesResult.data ?? [];

      const results = await Promise.all(
        edges.map(async (edge) => {
          const nodeResult = await store.getNode(edge.from_node);
          return {
            node: nodeResult.data
              ? { id: nodeResult.data.id, title: nodeResult.data.title, type: nodeResult.data.type }
              : { id: edge.from_node, title: edge.from_node, type: 'unknown' },
            edge_type: edge.type,
          };
        }),
      );

      fmt.success({ origin: nodeId, direction: 'parents', results });
    });

  // ── children ────────────────────────────────────────────────────────────────
  prog
    .command('children <node-id>')
    .description('Get all child nodes (outgoing edges)')
    .option('--json', 'Output as JSON')
    .action(async (nodeId: string, opts: { json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      requireAuth();

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const edgesResult = await store.listEdgesFromNode(nodeId);
      const edges = edgesResult.data ?? [];

      const results = await Promise.all(
        edges.map(async (edge) => {
          const nodeResult = await store.getNode(edge.to_node);
          return {
            node: nodeResult.data
              ? { id: nodeResult.data.id, title: nodeResult.data.title, type: nodeResult.data.type }
              : { id: edge.to_node, title: edge.to_node, type: 'unknown' },
            edge_type: edge.type,
          };
        }),
      );

      fmt.success({ origin: nodeId, direction: 'children', results });
    });

  // ── tree ─────────────────────────────────────────────────────────────────────
  prog
    .command('tree <node-id>')
    .description('Bounded hierarchy from a node')
    .option('--depth <n>', 'Max depth', '3')
    .option('--json', 'Output as JSON')
    .action(async (nodeId: string, opts: { depth: string; json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      requireAuth();

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const nodeResult = await store.getNode(nodeId);
      if (!nodeResult.data) {
        fmt.error('NODE_NOT_FOUND', `Node ${nodeId} not found`);
        return;
      }

      const [nodesResult, edgesResult] = await Promise.all([
        store.listNodesByNamespace(nodeResult.data.namespace),
        store.listEdgesByNamespace(nodeResult.data.namespace),
      ]);
      const adj = buildAdjacencyList(nodesResult.data ?? [], edgesResult.data ?? []);
      const depth = parseInt(opts.depth, 10);
      const result = bfs(adj, nodeId, depth, 'outbound');

      fmt.success({ origin: nodeId, depth, nodes: result.nodes, edges: result.edges, total_nodes: result.nodes.length, total_edges: result.edges.length });
    });

  // ── explain ──────────────────────────────────────────────────────────────────
  prog
    .command('explain <node-id>')
    .description('Summary + provenance + top neighbors for a node')
    .option('--json', 'Output as JSON')
    .action(async (nodeId: string, opts: { json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      requireAuth();

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const nodeResult = await store.getNode(nodeId);
      if (!nodeResult.data) {
        fmt.error('NODE_NOT_FOUND', `Node ${nodeId} not found`);
        return;
      }

      const node = nodeResult.data;
      const [edgesFrom, edgesTo] = await Promise.all([
        store.listEdgesFromNode(nodeId),
        store.listEdgesToNode(nodeId),
      ]);

      fmt.success({
        node: {
          id: node.id,
          title: node.title,
          type: node.type,
          namespace: node.namespace,
          body: node.body,
          last_confirmed_at: node.last_confirmed_at,
        },
        outgoing_edges: (edgesFrom.data ?? []).slice(0, 10),
        incoming_edges: (edgesTo.data ?? []).slice(0, 10),
        sources: node.sources,
      });
    });

  // ── context ──────────────────────────────────────────────────────────────────
  prog
    .command('context <node-id>')
    .description('Optimal node set for LLM prompt assembly')
    .option('--max-nodes <n>', 'Maximum nodes to return', '20')
    .option('--json', 'Output as JSON')
    .action(async (nodeId: string, opts: { maxNodes: string; json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      requireAuth();

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const nodeResult = await store.getNode(nodeId);
      if (!nodeResult.data) {
        fmt.error('NODE_NOT_FOUND', `Node ${nodeId} not found`);
        return;
      }

      const [nodesResult, edgesResult] = await Promise.all([
        store.listNodesByNamespace(nodeResult.data.namespace),
        store.listEdgesByNamespace(nodeResult.data.namespace),
      ]);

      const maxNodes = parseInt(opts.maxNodes, 10);
      const adj = buildAdjacencyList(nodesResult.data ?? [], edgesResult.data ?? []);

      // Hub-weighted k-hop: BFS with scoring by degree
      const bfsResult = khop(adj, nodeId, 3);
      const degreeScore = (id: string) =>
        (adj.outEdges.get(id)?.length ?? 0) + (adj.inEdges.get(id)?.length ?? 0);

      const scored = bfsResult.nodes.map((n) => ({
        ...n,
        score: (1 / (n.hop + 1)) * (1 + degreeScore(n.id) * 0.1),
      }));
      scored.sort((a, b) => b.score - a.score);

      fmt.success({
        origin: nodeId,
        max_nodes: maxNodes,
        nodes: scored.slice(0, maxNodes),
        total_available: scored.length,
      });
    });
}
