import type { Node, Edge } from '../schema/types.js';
import { buildAdjacencyList } from '../graph/adjacency.js';

export interface DegreeStats {
  id: string;
  title: string;
  in_degree: number;
  out_degree: number;
  total_degree: number;
  degree_centrality: number; // normalized [0,1] by (n-1)
}

/**
 * Degree distribution — computes in/out/total degree and normalized degree centrality for each node.
 * Returns per-node stats sorted by total_degree descending,
 * plus aggregate histogram buckets.
 */
export function computeDegreeDistribution(nodes: Node[], edges: Edge[]): {
  nodes: DegreeStats[];
  histogram: Array<{ bucket: string; count: number }>;
  max_degree: number;
  mean_degree: number;
} {
  const adj = buildAdjacencyList(nodes, edges);
  const n = nodes.length;
  const norm = n > 1 ? n - 1 : 1;

  const stats: DegreeStats[] = nodes.map((node) => {
    const inDeg = adj.inEdges.get(node.id)?.length ?? 0;
    const outDeg = adj.outEdges.get(node.id)?.length ?? 0;
    const total = inDeg + outDeg;
    return {
      id: node.id,
      title: node.title,
      in_degree: inDeg,
      out_degree: outDeg,
      total_degree: total,
      degree_centrality: parseFloat((total / norm).toFixed(4)),
    };
  });

  stats.sort((a, b) => b.total_degree - a.total_degree);

  const maxDeg = stats[0]?.total_degree ?? 0;
  const meanDeg = n > 0 ? stats.reduce((s, x) => s + x.total_degree, 0) / n : 0;

  // Histogram in buckets of size ceil(max/10)
  const bucketSize = Math.max(1, Math.ceil(maxDeg / 10));
  const bucketMap = new Map<number, number>();
  for (const s of stats) {
    const bucket = Math.floor(s.total_degree / bucketSize) * bucketSize;
    bucketMap.set(bucket, (bucketMap.get(bucket) ?? 0) + 1);
  }

  const histogram = [...bucketMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([bucket, count]) => ({
      bucket: `${bucket}–${bucket + bucketSize - 1}`,
      count,
    }));

  return {
    nodes: stats,
    histogram,
    max_degree: maxDeg,
    mean_degree: parseFloat(meanDeg.toFixed(4)),
  };
}
