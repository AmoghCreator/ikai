import type { Node, Edge } from '../schema/types.js';
import { buildAdjacencyList } from '../graph/adjacency.js';

/**
 * PageRank — power-iteration (teleport damping = 0.85, up to 50 iterations until convergence).
 * Returns a map of node ID → PageRank score.
 *
 * Extracted from hubs command as a standalone reusable function.
 */
export function computePageRank(
  nodes: Node[],
  edges: Edge[],
  damping = 0.85,
  maxIterations = 50,
  tolerance = 1e-6,
): Map<string, number> {
  const adj = buildAdjacencyList(nodes, edges);
  const n = nodes.length;
  if (n === 0) return new Map();

  let scores = new Map<string, number>(nodes.map((node) => [node.id, 1 / n]));

  for (let iter = 0; iter < maxIterations; iter++) {
    const newScores = new Map<string, number>();
    let delta = 0;

    for (const node of nodes) {
      let score = (1 - damping) / n;
      const inEdges = adj.inEdges.get(node.id) ?? [];
      for (const edge of inEdges) {
        const fromDegree = adj.outEdges.get(edge.from_node)?.length ?? 1;
        score += damping * (scores.get(edge.from_node) ?? 0) / fromDegree;
      }
      newScores.set(node.id, score);
      delta += Math.abs(score - (scores.get(node.id) ?? 0));
    }

    scores = newScores;
    if (delta < tolerance) break;
  }

  return scores;
}
