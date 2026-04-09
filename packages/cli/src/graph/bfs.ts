import type { Node, Edge } from '../schema/types.js';
import type { AdjacencyList } from './adjacency.js';

export interface TraversalNode {
  id: string;
  title: string;
  type: string;
  namespace: string;
  hop: number;
}

type Direction = 'inbound' | 'outbound' | 'both';

/**
 * BFS traversal — T039
 */
export function bfs(
  adj: AdjacencyList,
  startId: string,
  maxDepth: number = 3,
  direction: Direction = 'both',
): { nodes: TraversalNode[]; edges: Edge[] } {
  const visited = new Set<string>();
  const resultNodes: TraversalNode[] = [];
  const resultEdges: Edge[] = [];
  const edgeSet = new Set<string>();

  const queue: Array<{ id: string; hop: number }> = [{ id: startId, hop: 0 }];
  visited.add(startId);

  while (queue.length > 0) {
    const current = queue.shift()!;
    const node = adj.nodeMap.get(current.id);
    if (!node) continue;

    resultNodes.push({
      id: node.id,
      title: node.title,
      type: node.type,
      namespace: node.namespace,
      hop: current.hop,
    });

    if (current.hop >= maxDepth) continue;

    const neighbors: Edge[] = [];
    if (direction === 'outbound' || direction === 'both') {
      neighbors.push(...(adj.outEdges.get(current.id) ?? []));
    }
    if (direction === 'inbound' || direction === 'both') {
      neighbors.push(...(adj.inEdges.get(current.id) ?? []));
    }

    for (const edge of neighbors) {
      const neighborId = edge.from_node === current.id ? edge.to_node : edge.from_node;
      if (!edgeSet.has(edge.id)) {
        resultEdges.push(edge);
        edgeSet.add(edge.id);
      }
      if (!visited.has(neighborId)) {
        visited.add(neighborId);
        queue.push({ id: neighborId, hop: current.hop + 1 });
      }
    }
  }

  return { nodes: resultNodes, edges: resultEdges };
}
