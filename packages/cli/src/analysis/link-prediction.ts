import type { Node, Edge } from '../schema/types.js';

export interface LinkPrediction {
  from: string;
  to: string;
  score: number;
  commonNeighbors: string[];
}

/**
 * Link prediction via common-neighbor score — T079
 *
 * For all non-adjacent pairs in the same namespace, computes the number of
 * common neighbors. Returns top-k predictions sorted by score descending.
 */
export function predictLinks(
  nodes: Node[],
  edges: Edge[],
  topK = 10,
): LinkPrediction[] {
  if (nodes.length < 2) return [];

  // Build undirected neighbor sets
  const neighbors = new Map<string, Set<string>>(nodes.map((n) => [n.id, new Set()]));
  const edgeSet = new Set<string>();

  for (const e of edges) {
    if (!neighbors.has(e.from_node) || !neighbors.has(e.to_node)) continue;
    neighbors.get(e.from_node)!.add(e.to_node);
    neighbors.get(e.to_node)!.add(e.from_node);
    edgeSet.add(`${e.from_node}::${e.to_node}`);
    edgeSet.add(`${e.to_node}::${e.from_node}`);
  }

  const ids = nodes.map((n) => n.id);
  const predictions: LinkPrediction[] = [];

  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const u = ids[i]!;
      const v = ids[j]!;

      // Skip already-connected pairs
      if (edgeSet.has(`${u}::${v}`)) continue;

      const Nu = neighbors.get(u)!;
      const Nv = neighbors.get(v)!;
      const common: string[] = [];
      for (const n of Nu) {
        if (Nv.has(n)) common.push(n);
      }

      if (common.length > 0) {
        predictions.push({ from: u, to: v, score: common.length, commonNeighbors: common });
      }
    }
  }

  predictions.sort((a, b) => b.score - a.score);
  return predictions.slice(0, topK);
}
