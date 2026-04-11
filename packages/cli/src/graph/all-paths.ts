import type { Edge } from '../schema/types.js';
import type { AdjacencyList } from './adjacency.js';
import type { TraversalNode } from './bfs.js';

export interface SimplePath {
  nodes: TraversalNode[];
  edges: Edge[];
  total_weight: number;
}

/**
 * All simple paths between fromId and toId — DFS-based.
 *
 * Returns up to `maxPaths` paths, each of length at most `maxDepth` hops.
 * Paths are ordered by total_weight (ascending — lighter = stronger link weight).
 *
 * Use sparingly on large graphs; complexity is exponential in the worst case.
 */
export function allSimplePaths(
  adj: AdjacencyList,
  fromId: string,
  toId: string,
  maxDepth: number = 6,
  maxPaths: number = 10,
  direction: 'inbound' | 'outbound' | 'both' = 'both',
): SimplePath[] {
  if (!adj.nodeMap.has(fromId) || !adj.nodeMap.has(toId)) return [];

  if (fromId === toId) {
    const node = adj.nodeMap.get(fromId)!;
    return [{
      nodes: [{ id: node.id, title: node.title, type: node.type, namespace: node.namespace, hop: 0 }],
      edges: [],
      total_weight: 0,
    }];
  }

  const results: SimplePath[] = [];
  const visited = new Set<string>([fromId]);
  const pathNodeIds: string[] = [fromId];
  const pathEdges: Edge[] = [];

  function dfs(currentId: string, depth: number): void {
    if (results.length >= maxPaths) return;
    if (depth > maxDepth) return;

    const edgesToCheck: Edge[] = [];
    if (direction === 'outbound' || direction === 'both') {
      edgesToCheck.push(...(adj.outEdges.get(currentId) ?? []));
    }
    if (direction === 'inbound' || direction === 'both') {
      edgesToCheck.push(...(adj.inEdges.get(currentId) ?? []));
    }

    for (const edge of edgesToCheck) {
      if (results.length >= maxPaths) return;
      const neighborId = edge.from_node === currentId ? edge.to_node : edge.from_node;

      if (neighborId === toId) {
        // Found a complete path
        const fullNodeIds = [...pathNodeIds, neighborId];
        const fullEdges = [...pathEdges, edge];
        const totalWeight = fullEdges.reduce((sum, e) => sum + (e.weight ?? 0.5), 0);
        const nodes: TraversalNode[] = fullNodeIds.map((id, hop) => {
          const node = adj.nodeMap.get(id);
          return node
            ? { id: node.id, title: node.title, type: node.type, namespace: node.namespace, hop }
            : { id, title: id, type: 'unknown', namespace: '', hop };
        });
        results.push({ nodes, edges: fullEdges, total_weight: totalWeight });
        continue;
      }

      if (!visited.has(neighborId)) {
        visited.add(neighborId);
        pathNodeIds.push(neighborId);
        pathEdges.push(edge);
        dfs(neighborId, depth + 1);
        pathNodeIds.pop();
        pathEdges.pop();
        visited.delete(neighborId);
      }
    }
  }

  dfs(fromId, 1);

  results.sort((a, b) => b.total_weight - a.total_weight); // Higher total weight = stronger connections = rank first
  return results;
}
