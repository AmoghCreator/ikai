import type { Edge } from '../schema/types.js';
import type { AdjacencyList } from '../graph/adjacency.js';

export interface RedundantEdge {
  edge_id: string;
  from: string;
  to: string;
  type: string;
}

/**
 * Transitive reduction — T054
 * Identify edges that can be inferred transitively (simple 2-hop check).
 */
export function detectTransitivelyRedundantEdges(adj: AdjacencyList, edges: Edge[]): RedundantEdge[] {
  const reachableInTwoHops = new Map<string, Set<string>>();

  // For each node, find all nodes reachable in exactly 2 hops
  for (const [id] of adj.nodeMap) {
    const twoHop = new Set<string>();
    for (const edge of adj.outEdges.get(id) ?? []) {
      for (const edge2 of adj.outEdges.get(edge.to_node) ?? []) {
        twoHop.add(edge2.to_node);
      }
    }
    reachableInTwoHops.set(id, twoHop);
  }

  const redundant: RedundantEdge[] = [];
  for (const edge of edges) {
    // If there's a path of length >= 2 from from_node to to_node, this edge may be redundant
    const twoHop = reachableInTwoHops.get(edge.from_node);
    if (twoHop?.has(edge.to_node)) {
      redundant.push({
        edge_id: edge.id,
        from: edge.from_node,
        to: edge.to_node,
        type: edge.type,
      });
    }
  }
  return redundant;
}
