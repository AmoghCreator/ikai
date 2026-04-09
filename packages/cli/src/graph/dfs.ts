import type { Edge } from '../schema/types.js';
import type { AdjacencyList } from './adjacency.js';
import type { TraversalNode } from './bfs.js';

type Direction = 'inbound' | 'outbound' | 'both';

/**
 * DFS traversal — T040
 */
export function dfs(
  adj: AdjacencyList,
  startId: string,
  maxDepth: number = 3,
  direction: Direction = 'both',
): { nodes: TraversalNode[]; edges: Edge[] } {
  const visited = new Set<string>();
  const resultNodes: TraversalNode[] = [];
  const resultEdges: Edge[] = [];
  const edgeSet = new Set<string>();

  function visit(id: string, hop: number): void {
    if (visited.has(id) || hop > maxDepth) return;
    visited.add(id);

    const node = adj.nodeMap.get(id);
    if (!node) return;

    resultNodes.push({
      id: node.id,
      title: node.title,
      type: node.type,
      namespace: node.namespace,
      hop,
    });

    const neighbors: Edge[] = [];
    if (direction === 'outbound' || direction === 'both') {
      neighbors.push(...(adj.outEdges.get(id) ?? []));
    }
    if (direction === 'inbound' || direction === 'both') {
      neighbors.push(...(adj.inEdges.get(id) ?? []));
    }

    for (const edge of neighbors) {
      if (!edgeSet.has(edge.id)) {
        resultEdges.push(edge);
        edgeSet.add(edge.id);
      }
      const neighborId = edge.from_node === id ? edge.to_node : edge.from_node;
      visit(neighborId, hop + 1);
    }
  }

  visit(startId, 0);
  return { nodes: resultNodes, edges: resultEdges };
}
