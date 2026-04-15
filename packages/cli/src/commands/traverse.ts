import { Command } from 'commander';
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
import { getStore, createFormatter } from '../index.js';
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
    .option('--llm', 'Compact output for LLM context')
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
      llm?: boolean;
    }) => {
      const fmt = createFormatter(opts);
      requireAuth();

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }
      if (opts.remote && !store.isOnline) {
        fmt.error('OFFLINE', 'Remote store is not reachable');
        return;
      }

      const nodeResult = await store.resolveNodeByPrefix(nodeId);
      if (!nodeResult.data) {
        fmt.error(nodeResult.error?.code ?? 'NODE_NOT_FOUND', nodeResult.error?.message ?? `Node ${nodeId} not found`);
        return;
      }
      // Use the resolved full ID from here on
      const resolvedId = nodeResult.data.id;

      const namespace = opts.namespace ?? nodeResult.data.namespace;
      const [nodesResult, edgesResult] = await Promise.all([
        store.listNodesByNamespace(namespace),
        store.listEdgesByNamespace(namespace),
      ]);

      const nodes = nodesResult.data ?? [];
      const edges = edgesResult.data ?? [];
      const adj = buildAdjacencyList(nodes, edges);

      // Resolve --to prefix if provided
      let resolvedTo: string | undefined;
      if (opts.to) {
        const toResult = await store.resolveNodeByPrefix(opts.to);
        if (!toResult.data) {
          fmt.error(toResult.error?.code ?? 'NODE_NOT_FOUND', toResult.error?.message ?? `Target node ${opts.to} not found`);
          return;
        }
        resolvedTo = toResult.data.id;
      }

      const depth = parseInt(opts.depth, 10);
      const dir = opts.direction as 'inbound' | 'outbound' | 'both';
      let result: { nodes: unknown[]; edges: unknown[] } = { nodes: [], edges: [] };

      switch (opts.algo) {
        case 'bfs':
          result = bfs(adj, resolvedId, depth, dir);
          break;
        case 'dfs':
          result = dfs(adj, resolvedId, depth, dir);
          break;
        case 'khop':
          result = khop(adj, resolvedId, parseInt(opts.k, 10));
          break;
        case 'shortest-path': {
          if (!resolvedTo) {
            fmt.error('VALIDATION_ERROR', '--to is required for shortest-path algorithm');
            return;
          }
          const sp = shortestPath(adj, resolvedId, resolvedTo);
          if (!sp) {
            fmt.error('NODE_NOT_FOUND', `No path found between ${resolvedId} and ${resolvedTo}`);
            return;
          }
          result = sp;
          break;
        }
        case 'dijkstra': {
          if (!resolvedTo) {
            fmt.error('VALIDATION_ERROR', '--to is required for dijkstra algorithm');
            return;
          }
          const dp = dijkstra(adj, resolvedId, resolvedTo, dir);
          if (!dp) {
            fmt.error('NODE_NOT_FOUND', `No path found between ${resolvedId} and ${resolvedTo}`);
            return;
          }
          fmt.success({
            algorithm: opts.algo,
            origin: resolvedId,
            target: resolvedTo,
            total_weight: dp.total_weight,
            nodes: dp.nodes,
            edges: dp.edges,
            total_nodes: dp.nodes.length,
            total_edges: dp.edges.length,
          });
          return;
        }
        case 'all-paths': {
          if (!resolvedTo) {
            fmt.error('VALIDATION_ERROR', '--to is required for all-paths algorithm');
            return;
          }
          const maxPaths = parseInt(opts.limit ?? '10', 10);
          const paths = allSimplePaths(adj, resolvedId, resolvedTo, depth, maxPaths, dir);
          fmt.success({
            algorithm: opts.algo,
            origin: resolvedId,
            target: resolvedTo,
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
          if (!resolvedTo) {
            fmt.error('VALIDATION_ERROR', '--to is required for lca algorithm');
            return;
          }
          const lcas = lowestCommonAncestors(adj, resolvedId, resolvedTo);
          fmt.success({
            algorithm: opts.algo,
            node_a: resolvedId,
            node_b: resolvedTo,
            total_lcas: lcas.length,
            ancestors: lcas,
          });
          return;
        }
        case 'reachable': {
          if (!resolvedTo) {
            fmt.error('VALIDATION_ERROR', '--to is required for reachable algorithm');
            return;
          }
          const r = reachability(adj, resolvedId, resolvedTo, dir);
          fmt.success({
            algorithm: opts.algo,
            from: resolvedId,
            to: resolvedTo,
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
        origin: resolvedId,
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
    .option('--llm', 'Compact output for LLM context')
    .action(async (nodeId: string, opts: { json?: boolean; llm?: boolean }) => {
      const fmt = createFormatter(opts);
      requireAuth();

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const resolved = await store.resolveNodeByPrefix(nodeId);
      if (!resolved.data) {
        fmt.error(resolved.error?.code ?? 'NODE_NOT_FOUND', resolved.error?.message ?? `Node ${nodeId} not found`);
        return;
      }
      const fullId = resolved.data.id;

      const edgesResult = await store.listEdgesToNode(fullId);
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

      fmt.success({ origin: fullId, direction: 'parents', results });
    });

  // ── children ────────────────────────────────────────────────────────────────
  prog
    .command('children <node-id>')
    .description('Get all child nodes (outgoing edges)')
    .option('--json', 'Output as JSON')
    .option('--llm', 'Compact output for LLM context')
    .action(async (nodeId: string, opts: { json?: boolean; llm?: boolean }) => {
      const fmt = createFormatter(opts);
      requireAuth();

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const resolved = await store.resolveNodeByPrefix(nodeId);
      if (!resolved.data) {
        fmt.error(resolved.error?.code ?? 'NODE_NOT_FOUND', resolved.error?.message ?? `Node ${nodeId} not found`);
        return;
      }
      const fullId = resolved.data.id;

      const edgesResult = await store.listEdgesFromNode(fullId);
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

      fmt.success({ origin: fullId, direction: 'children', results });
    });

  // ── tree ─────────────────────────────────────────────────────────────────────
  prog
    .command('tree <node-id>')
    .description('Bounded hierarchy from a node')
    .option('--depth <n>', 'Max depth', '3')
    .option('--json', 'Output as JSON')
    .option('--llm', 'Compact output for LLM context')
    .action(async (nodeId: string, opts: { depth: string; json?: boolean; llm?: boolean }) => {
      const fmt = createFormatter(opts);
      requireAuth();

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const nodeResult = await store.resolveNodeByPrefix(nodeId);
      if (!nodeResult.data) {
        fmt.error(nodeResult.error?.code ?? 'NODE_NOT_FOUND', nodeResult.error?.message ?? `Node ${nodeId} not found`);
        return;
      }
      const resolvedTreeId = nodeResult.data.id;

      const [nodesResult, edgesResult] = await Promise.all([
        store.listNodesByNamespace(nodeResult.data.namespace),
        store.listEdgesByNamespace(nodeResult.data.namespace),
      ]);
      const adj = buildAdjacencyList(nodesResult.data ?? [], edgesResult.data ?? []);
      const depth = parseInt(opts.depth, 10);
      const result = bfs(adj, resolvedTreeId, depth, 'outbound');

      fmt.success({ origin: resolvedTreeId, depth, nodes: result.nodes, edges: result.edges, total_nodes: result.nodes.length, total_edges: result.edges.length });
    });

  // ── explain ──────────────────────────────────────────────────────────────────
  prog
    .command('explain <node-id>')
    .description('Summary + provenance + top neighbors for a node')
    .option('--json', 'Output as JSON')
    .option('--llm', 'Compact output for LLM context')
    .action(async (nodeId: string, opts: { json?: boolean; llm?: boolean }) => {
      const fmt = createFormatter(opts);
      requireAuth();

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const nodeResult = await store.resolveNodeByPrefix(nodeId);
      if (!nodeResult.data) {
        fmt.error(nodeResult.error?.code ?? 'NODE_NOT_FOUND', nodeResult.error?.message ?? `Node ${nodeId} not found`);
        return;
      }

      const node = nodeResult.data;
      const resolvedExplainId = node.id;
      const [edgesFrom, edgesTo] = await Promise.all([
        store.listEdgesFromNode(resolvedExplainId),
        store.listEdgesToNode(resolvedExplainId),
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
    .option('--llm', 'Compact output for LLM context')
    .action(async (nodeId: string, opts: { maxNodes: string; json?: boolean; llm?: boolean }) => {
      const fmt = createFormatter(opts);
      requireAuth();

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const nodeResult = await store.resolveNodeByPrefix(nodeId);
      if (!nodeResult.data) {
        fmt.error(nodeResult.error?.code ?? 'NODE_NOT_FOUND', nodeResult.error?.message ?? `Node ${nodeId} not found`);
        return;
      }
      const resolvedCtxId = nodeResult.data.id;

      const [nodesResult, edgesResult] = await Promise.all([
        store.listNodesByNamespace(nodeResult.data.namespace),
        store.listEdgesByNamespace(nodeResult.data.namespace),
      ]);

      const maxNodes = parseInt(opts.maxNodes, 10);
      const adj = buildAdjacencyList(nodesResult.data ?? [], edgesResult.data ?? []);

      // Hub-weighted k-hop: BFS with scoring by degree
      const bfsResult = khop(adj, resolvedCtxId, 3);
      const degreeScore = (id: string) =>
        (adj.outEdges.get(id)?.length ?? 0) + (adj.inEdges.get(id)?.length ?? 0);

      const scored = bfsResult.nodes.map((n) => ({
        ...n,
        score: (1 / (n.hop + 1)) * (1 + degreeScore(n.id) * 0.1),
      }));
      scored.sort((a, b) => b.score - a.score);

      fmt.success({
        origin: resolvedCtxId,
        max_nodes: maxNodes,
        nodes: scored.slice(0, maxNodes),
        total_available: scored.length,
      });
    });
}
