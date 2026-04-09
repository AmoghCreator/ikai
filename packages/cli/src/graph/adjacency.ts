import type { Node, Edge } from '../schema/types.js';

export interface AdjacencyList {
  nodeMap: Map<string, Node>;
  outEdges: Map<string, Edge[]>;
  inEdges: Map<string, Edge[]>;
}

/**
 * Build in-memory adjacency list from nodes and edges — T038
 */
export function buildAdjacencyList(nodes: Node[], edges: Edge[]): AdjacencyList {
  const nodeMap = new Map<string, Node>(nodes.map((n) => [n.id, n]));
  const outEdges = new Map<string, Edge[]>(nodes.map((n) => [n.id, []]));
  const inEdges = new Map<string, Edge[]>(nodes.map((n) => [n.id, []]));

  for (const edge of edges) {
    if (!outEdges.has(edge.from_node)) outEdges.set(edge.from_node, []);
    if (!inEdges.has(edge.to_node)) inEdges.set(edge.to_node, []);
    outEdges.get(edge.from_node)!.push(edge);
    inEdges.get(edge.to_node)!.push(edge);
  }

  return { nodeMap, outEdges, inEdges };
}
