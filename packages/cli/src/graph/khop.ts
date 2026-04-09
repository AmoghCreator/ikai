import type { Edge } from '../schema/types.js';
import type { AdjacencyList } from './adjacency.js';
import type { TraversalNode } from './bfs.js';

/**
 * K-hop expansion — T041
 * Returns all nodes within k hops from the start node.
 */
export function khop(
  adj: AdjacencyList,
  startId: string,
  k: number = 2,
): { nodes: TraversalNode[]; edges: Edge[] } {
  const visited = new Set<string>();
  const resultNodes: TraversalNode[] = [];
  const resultEdges: Edge[] = [];
  const edgeSet = new Set<string>();

  const frontier = new Set<string>([startId]);
  visited.add(startId);

  const startNode = adj.nodeMap.get(startId);
  if (startNode) {
    resultNodes.push({ id: startNode.id, title: startNode.title, type: startNode.type, namespace: startNode.namespace, hop: 0 });
  }

  for (let hop = 1; hop <= k; hop++) {
    const nextFrontier = new Set<string>();
    for (const id of frontier) {
      const allEdges = [
        ...(adj.outEdges.get(id) ?? []),
        ...(adj.inEdges.get(id) ?? []),
      ];
      for (const edge of allEdges) {
        if (!edgeSet.has(edge.id)) {
          resultEdges.push(edge);
          edgeSet.add(edge.id);
        }
        const neighborId = edge.from_node === id ? edge.to_node : edge.from_node;
        if (!visited.has(neighborId)) {
          visited.add(neighborId);
          nextFrontier.add(neighborId);
          const node = adj.nodeMap.get(neighborId);
          if (node) {
            resultNodes.push({ id: node.id, title: node.title, type: node.type, namespace: node.namespace, hop });
          }
        }
      }
    }
    frontier.clear();
    for (const id of nextFrontier) frontier.add(id);
  }

  return { nodes: resultNodes, edges: resultEdges };
}
