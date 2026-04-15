import type { Node, Edge } from '../schema/types.js';

export interface JaccardPrediction {
  from: string;
  to: string;
  score: number;
  common_neighbors: number;
  union_neighbors: number;
}

export interface AdamicAdarPrediction {
  from: string;
  to: string;
  score: number;
  common_neighbors: string[];
}

/**
 * Jaccard coefficient link prediction — CN(u,v) / |N(u) ∪ N(v)|.
 * Returns top-k non-adjacent pairs ranked by Jaccard score.
 */
export function jaccardLinkPrediction(
  nodes: Node[],
  edges: Edge[],
  topK = 10,
): JaccardPrediction[] {
  if (nodes.length < 2) return [];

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
  const predictions: JaccardPrediction[] = [];

  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const u = ids[i]!;
      const v = ids[j]!;
      if (edgeSet.has(`${u}::${v}`)) continue;

      const Nu = neighbors.get(u)!;
      const Nv = neighbors.get(v)!;
      let common = 0;
      for (const n of Nu) { if (Nv.has(n)) common++; }
      const union = Nu.size + Nv.size - common;

      if (common > 0 && union > 0) {
        predictions.push({
          from: u,
          to: v,
          score: parseFloat((common / union).toFixed(4)),
          common_neighbors: common,
          union_neighbors: union,
        });
      }
    }
  }

  predictions.sort((a, b) => b.score - a.score);
  return predictions.slice(0, topK);
}

/**
 * Adamic-Adar link prediction — Σ 1/log(degree(z)) for common neighbors z.
 * Penalizes high-degree hubs as "less informative" bridges.
 * Returns top-k non-adjacent pairs.
 */
export function adamicAdarLinkPrediction(
  nodes: Node[],
  edges: Edge[],
  topK = 10,
): AdamicAdarPrediction[] {
  if (nodes.length < 2) return [];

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
  const predictions: AdamicAdarPrediction[] = [];

  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const u = ids[i]!;
      const v = ids[j]!;
      if (edgeSet.has(`${u}::${v}`)) continue;

      const Nu = neighbors.get(u)!;
      const Nv = neighbors.get(v)!;
      const commonNeighbors: string[] = [];
      let score = 0;

      for (const z of Nu) {
        if (Nv.has(z)) {
          const deg = neighbors.get(z)?.size ?? 1;
          if (deg > 1) score += 1 / Math.log(deg);
          commonNeighbors.push(z);
        }
      }

      if (commonNeighbors.length > 0) {
        predictions.push({ from: u, to: v, score: parseFloat(score.toFixed(4)), common_neighbors: commonNeighbors });
      }
    }
  }

  predictions.sort((a, b) => b.score - a.score);
  return predictions.slice(0, topK);
}

export interface ContentSimilarityPrediction {
  from: string;
  from_title: string;
  to: string;
  to_title: string;
  /** Jaccard coefficient on the shared-word set of (title + body) */
  score: number;
  shared_terms: string[];
}

/**
 * Content-based link prediction — T080-content
 *
 * Computes word-set Jaccard similarity between every non-adjacent pair using
 * each node's title + body text. This catches cross-document connections that
 * are semantically related but use different structural vocabulary, which the
 * topology-based predictors (common-neighbor, Jaccard, Adamic-Adar) miss
 * entirely when clusters are disconnected.
 *
 * Stop-words and single-character tokens are filtered before scoring so that
 * common function words ("the", "a", "is") do not inflate the score.
 */
export function contentSimilarityPrediction(
  nodes: Node[],
  edges: Edge[],
  topK = 10,
  minScore = 0.02,
): ContentSimilarityPrediction[] {
  if (nodes.length < 2) return [];

  const STOP_WORDS = new Set([
    'a', 'an', 'the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for',
    'of', 'with', 'by', 'from', 'is', 'are', 'was', 'were', 'be', 'been',
    'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would',
    'could', 'should', 'may', 'might', 'shall', 'can', 'need', 'that',
    'this', 'these', 'those', 'it', 'its', 'as', 'if', 'then', 'than',
    'so', 'not', 'no', 'nor', 'yet', 'both', 'either', 'each', 'which',
  ]);

  const tokenise = (n: Node): Set<string> => {
    const text = `${n.title} ${n.body ?? ''}`;
    const words = text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 1 && !STOP_WORDS.has(w));
    return new Set(words);
  };

  const edgeSet = new Set<string>();
  for (const e of edges) {
    edgeSet.add(`${e.from_node}::${e.to_node}`);
    edgeSet.add(`${e.to_node}::${e.from_node}`);
  }

  // Build per-node source sets for same-document detection.
  // Nodes that share a common source came from the same ingested document —
  // they already have structural edges and share heavy vocabulary overlap,
  // which drowns out genuine cross-document connections.
  const sourceMap = new Map(nodes.map((n) => [n.id, new Set(n.sources ?? [])]));

  const tokenMap = new Map(nodes.map((n) => [n.id, tokenise(n)]));
  const predictions: ContentSimilarityPrediction[] = [];

  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const u = nodes[i]!;
      const v = nodes[j]!;
      if (edgeSet.has(`${u.id}::${v.id}`)) continue;

      // Skip same-source pairs — content similarity within a single document
      // is expected and not useful for cross-document link prediction.
      const Su = sourceMap.get(u.id)!;
      const Sv = sourceMap.get(v.id)!;
      if (Su.size > 0 && Sv.size > 0) {
        let shared = false;
        for (const s of Su) { if (Sv.has(s)) { shared = true; break; } }
        if (shared) continue;
      }

      const Tu = tokenMap.get(u.id)!;
      const Tv = tokenMap.get(v.id)!;

      const shared: string[] = [];
      for (const w of Tu) {
        if (Tv.has(w)) shared.push(w);
      }

      const union = Tu.size + Tv.size - shared.length;
      if (union === 0) continue;
      const score = shared.length / union;

      if (score >= minScore) {
        predictions.push({
          from: u.id,
          from_title: u.title,
          to: v.id,
          to_title: v.title,
          score: parseFloat(score.toFixed(4)),
          shared_terms: shared.sort(),
        });
      }
    }
  }

  predictions.sort((a, b) => b.score - a.score);
  return predictions.slice(0, topK);
}
