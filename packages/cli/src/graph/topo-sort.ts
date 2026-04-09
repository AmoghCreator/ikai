import type { AdjacencyList } from './adjacency.js';

/**
 * Topological sort (Kahn's algorithm) — T043
 * Returns nodes in topological order, or null if a cycle is detected.
 */
export function topoSort(adj: AdjacencyList): string[] | null {
  const inDegree = new Map<string, number>();
  for (const id of adj.nodeMap.keys()) {
    inDegree.set(id, 0);
  }
  for (const [, edges] of adj.outEdges) {
    for (const edge of edges) {
      inDegree.set(edge.to_node, (inDegree.get(edge.to_node) ?? 0) + 1);
    }
  }

  const queue: string[] = [];
  for (const [id, deg] of inDegree) {
    if (deg === 0) queue.push(id);
  }

  const result: string[] = [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    result.push(id);
    for (const edge of adj.outEdges.get(id) ?? []) {
      const deg = (inDegree.get(edge.to_node) ?? 1) - 1;
      inDegree.set(edge.to_node, deg);
      if (deg === 0) queue.push(edge.to_node);
    }
  }

  if (result.length !== adj.nodeMap.size) return null; // cycle detected
  return result;
}
