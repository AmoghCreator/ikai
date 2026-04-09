import type { Node, Edge } from '../schema/types.js';
import { buildAdjacencyList } from '../graph/adjacency.js';

/**
 * Betweenness centrality — T075
 *
 * Brandes algorithm O(V*E). Returns a map of node ID → normalized betweenness score [0,1].
 * Used by lint for bridge node detection and by federation publish quality gate.
 */
export function computeBetweenness(
  nodes: Node[],
  edges: Edge[],
): Map<string, number> {
  const adj = buildAdjacencyList(nodes, edges);
  const ids = nodes.map((n) => n.id);
  const n = ids.length;
  const cb = new Map<string, number>(ids.map((id) => [id, 0]));

  for (const s of ids) {
    const stack: string[] = [];
    const pred = new Map<string, string[]>(ids.map((id) => [id, []]));
    const sigma = new Map<string, number>(ids.map((id) => [id, 0]));
    sigma.set(s, 1);
    const dist = new Map<string, number>(ids.map((id) => [id, -1]));
    dist.set(s, 0);
    const queue: string[] = [s];

    while (queue.length > 0) {
      const v = queue.shift()!;
      stack.push(v);
      const outEdgeList = adj.outEdges.get(v) ?? [];
      for (const edge of outEdgeList) {
        const w = edge.to_node;
        if (dist.get(w) === -1) {
          queue.push(w);
          dist.set(w, (dist.get(v) ?? 0) + 1);
        }
        if (dist.get(w) === (dist.get(v) ?? 0) + 1) {
          sigma.set(w, (sigma.get(w) ?? 0) + (sigma.get(v) ?? 0));
          pred.get(w)!.push(v);
        }
      }
    }

    const delta = new Map<string, number>(ids.map((id) => [id, 0]));
    while (stack.length > 0) {
      const w = stack.pop()!;
      for (const v of pred.get(w)!) {
        const coeff = ((sigma.get(v) ?? 0) / (sigma.get(w) ?? 1)) * (1 + (delta.get(w) ?? 0));
        delta.set(v, (delta.get(v) ?? 0) + coeff);
      }
      if (w !== s) {
        cb.set(w, (cb.get(w) ?? 0) + (delta.get(w) ?? 0));
      }
    }
  }

  // Normalize by (n-1)(n-2) for directed graphs
  const norm = n > 2 ? (n - 1) * (n - 2) : 1;
  for (const [id, val] of cb) {
    cb.set(id, val / norm);
  }

  return cb;
}
