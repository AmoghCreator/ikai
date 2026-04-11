import type { AdjacencyList } from './adjacency.js';

/**
 * Connected components on the undirected projection of the graph.
 * Returns an array of components, each as an array of node IDs.
 * Sorted by component size (largest first).
 */
export function connectedComponents(adj: AdjacencyList): string[][] {
  const visited = new Set<string>();
  const components: string[][] = [];

  for (const startId of adj.nodeMap.keys()) {
    if (visited.has(startId)) continue;

    // BFS on undirected version
    const component: string[] = [];
    const queue: string[] = [startId];
    visited.add(startId);

    while (queue.length > 0) {
      const id = queue.shift()!;
      component.push(id);

      const neighbors = new Set<string>();
      for (const e of adj.outEdges.get(id) ?? []) neighbors.add(e.to_node);
      for (const e of adj.inEdges.get(id) ?? []) neighbors.add(e.from_node);

      for (const neighborId of neighbors) {
        if (!visited.has(neighborId)) {
          visited.add(neighborId);
          queue.push(neighborId);
        }
      }
    }

    components.push(component);
  }

  components.sort((a, b) => b.length - a.length);
  return components;
}
