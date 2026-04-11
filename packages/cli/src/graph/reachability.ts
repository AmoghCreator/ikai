import type { AdjacencyList } from './adjacency.js';

/**
 * Reachability check — can `fromId` reach `toId`?
 *
 * Returns { reachable: boolean; distance: number | null; path: string[] | null }.
 * distance is the hop count along the shortest path, or null if unreachable.
 * path is the node ID sequence, or null if unreachable.
 */
export function reachability(
  adj: AdjacencyList,
  fromId: string,
  toId: string,
  direction: 'inbound' | 'outbound' | 'both' = 'both',
): { reachable: boolean; distance: number | null; path: string[] | null } {
  if (!adj.nodeMap.has(fromId) || !adj.nodeMap.has(toId)) {
    return { reachable: false, distance: null, path: null };
  }

  if (fromId === toId) {
    return { reachable: true, distance: 0, path: [fromId] };
  }

  const visited = new Map<string, string | null>([[fromId, null]]); // id → predecessor
  const queue: Array<{ id: string; dist: number }> = [{ id: fromId, dist: 0 }];

  while (queue.length > 0) {
    const { id, dist } = queue.shift()!;

    const edgesToCheck = [];
    if (direction === 'outbound' || direction === 'both') {
      edgesToCheck.push(...(adj.outEdges.get(id) ?? []).map((e) => e.to_node));
    }
    if (direction === 'inbound' || direction === 'both') {
      edgesToCheck.push(...(adj.inEdges.get(id) ?? []).map((e) => e.from_node));
    }

    for (const neighborId of edgesToCheck) {
      if (!visited.has(neighborId)) {
        visited.set(neighborId, id);
        if (neighborId === toId) {
          // Reconstruct path
          const path: string[] = [];
          let cur: string | null = neighborId;
          while (cur !== null) {
            path.unshift(cur);
            cur = visited.get(cur) ?? null;
          }
          return { reachable: true, distance: dist + 1, path };
        }
        queue.push({ id: neighborId, dist: dist + 1 });
      }
    }
  }

  return { reachable: false, distance: null, path: null };
}
