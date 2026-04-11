import type { Node, Edge } from '../schema/types.js';
import { buildAdjacencyList } from '../graph/adjacency.js';

/**
 * Closeness centrality — for each node, 1 / (average shortest-path distance to all reachable nodes).
 *
 * Uses BFS from each node on the undirected projection.
 * Returns a map of node ID → closeness score [0, 1].
 * Isolated nodes score 0.
 */
export function computeCloseness(nodes: Node[], edges: Edge[]): Map<string, number> {
  const adj = buildAdjacencyList(nodes, edges);
  const ids = nodes.map((n) => n.id);
  const result = new Map<string, number>();

  for (const startId of ids) {
    const dist = new Map<string, number>([[startId, 0]]);
    const queue: string[] = [startId];
    let totalDist = 0;
    let reached = 0;

    while (queue.length > 0) {
      const id = queue.shift()!;
      const d = dist.get(id)!;

      const neighbors = new Set<string>();
      for (const e of adj.outEdges.get(id) ?? []) neighbors.add(e.to_node);
      for (const e of adj.inEdges.get(id) ?? []) neighbors.add(e.from_node);

      for (const neighborId of neighbors) {
        if (!dist.has(neighborId)) {
          dist.set(neighborId, d + 1);
          totalDist += d + 1;
          reached++;
          queue.push(neighborId);
        }
      }
    }

    if (reached === 0) {
      result.set(startId, 0);
    } else {
      // Normalized closeness: (reached / (n-1)) * (reached / totalDist)
      // Accounts for disconnected graphs (Wasserman–Faust formula)
      const n = ids.length;
      result.set(startId, ((reached / (n - 1)) * (reached / totalDist)));
    }
  }

  return result;
}
