import { Command } from 'commander';
import { OutputFormatter } from '../output/formatter.js';
import { requireAuth } from '../auth/token.js';
import { buildAdjacencyList } from '../graph/adjacency.js';
import { bfs } from '../graph/bfs.js';
import { dfs } from '../graph/dfs.js';
import { khop } from '../graph/khop.js';
import { shortestPath } from '../graph/shortest-path.js';
import { getStore } from '../index.js';
import { program } from '../index.js';

export function registerTraverseCommands(prog: Command): void {
  // ── traverse ────────────────────────────────────────────────────────────────
  prog
    .command('traverse <node-id>')
    .description('Run a graph traversal algorithm from a node')
    .requiredOption('--algo <algo>', 'Algorithm: bfs|dfs|khop|shortest-path')
    .option('--depth <n>', 'Max traversal depth', '3')
    .option('--direction <dir>', 'Direction: inbound|outbound|both', 'both')
    .option('--k <n>', 'Hop count for khop', '2')
    .option('--to <node-id>', 'Target node for shortest-path')
    .option('--namespace <ns>', 'Namespace to traverse')
    .option('--json', 'Output as JSON')
    .action(async (nodeId: string, opts: {
      algo: string;
      depth: string;
      direction: string;
      k: string;
      to?: string;
      namespace?: string;
      json?: boolean;
    }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      requireAuth();

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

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
        default:
          fmt.error('VALIDATION_ERROR', `Unknown algorithm: ${opts.algo}. Use bfs|dfs|khop|shortest-path`);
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
          confidence: node.confidence,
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
