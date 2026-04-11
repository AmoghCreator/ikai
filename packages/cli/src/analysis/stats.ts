import type { Node, Edge } from '../schema/types.js';
import { buildAdjacencyList } from '../graph/adjacency.js';
import { connectedComponents } from '../graph/connected-components.js';

/**
 * Overall graph statistics summary — for quick LLM/human orientation in a namespace.
 */
export interface GraphStats {
  node_count: number;
  edge_count: number;
  density: number;              // edges / (n*(n-1))
  connected_components: number;
  largest_component_size: number;
  is_connected: boolean;
  avg_degree: number;
  avg_edge_weight: number;
  node_type_distribution: Record<string, number>;
  edge_type_distribution: Record<string, number>;
}

export function computeGraphStats(nodes: Node[], edges: Edge[]): GraphStats {
  const adj = buildAdjacencyList(nodes, edges);
  const n = nodes.length;
  const m = edges.length;

  const density = n > 1 ? m / (n * (n - 1)) : 0;

  const components = connectedComponents(adj);
  const largestSize = components[0]?.length ?? 0;

  const avgDegree = n > 0
    ? nodes.reduce((sum, node) => {
        return sum + (adj.inEdges.get(node.id)?.length ?? 0) + (adj.outEdges.get(node.id)?.length ?? 0);
      }, 0) / n
    : 0;

  const avgEdgeWeight = m > 0
    ? edges.reduce((sum, e) => sum + (e.weight ?? 0.5), 0) / m
    : 0;

  const nodeTypeDist: Record<string, number> = {};
  for (const node of nodes) {
    nodeTypeDist[node.type] = (nodeTypeDist[node.type] ?? 0) + 1;
  }

  const edgeTypeDist: Record<string, number> = {};
  for (const edge of edges) {
    edgeTypeDist[edge.type] = (edgeTypeDist[edge.type] ?? 0) + 1;
  }

  return {
    node_count: n,
    edge_count: m,
    density: parseFloat(density.toFixed(6)),
    connected_components: components.length,
    largest_component_size: largestSize,
    is_connected: components.length <= 1,
    avg_degree: parseFloat(avgDegree.toFixed(4)),
    avg_edge_weight: parseFloat(avgEdgeWeight.toFixed(4)),
    node_type_distribution: nodeTypeDist,
    edge_type_distribution: edgeTypeDist,
  };
}
