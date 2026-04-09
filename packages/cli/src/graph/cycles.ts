import type { AdjacencyList } from '../graph/adjacency.js';

/**
 * Cycle detection (DFS-based) — T050
 * Returns all cycles as ordered node ID arrays.
 */
export function detectCycles(adj: AdjacencyList): string[][] {
  const cycles: string[][] = [];
  const visited = new Set<string>();
  const inStack = new Set<string>();
  const stackPath: string[] = [];

  function dfs(id: string): void {
    visited.add(id);
    inStack.add(id);
    stackPath.push(id);

    for (const edge of adj.outEdges.get(id) ?? []) {
      const neighbor = edge.to_node;
      if (!visited.has(neighbor)) {
        dfs(neighbor);
      } else if (inStack.has(neighbor)) {
        // Found a cycle — extract it
        const cycleStart = stackPath.indexOf(neighbor);
        if (cycleStart !== -1) {
          cycles.push([...stackPath.slice(cycleStart)]);
        }
      }
    }

    stackPath.pop();
    inStack.delete(id);
  }

  for (const id of adj.nodeMap.keys()) {
    if (!visited.has(id)) dfs(id);
  }

  return cycles;
}
