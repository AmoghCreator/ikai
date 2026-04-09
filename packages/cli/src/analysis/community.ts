import type { Node, Edge } from '../schema/types.js';

/**
 * Louvain community detection — T076
 *
 * Simplified single-pass Louvain (greedy modularity maximization).
 * Returns a map of node ID → community label (string).
 */
export function detectCommunities(
  nodes: Node[],
  edges: Edge[],
): Map<string, string> {
  if (nodes.length === 0) return new Map();

  // Build undirected adjacency weights
  const weights = new Map<string, Map<string, number>>();
  for (const n of nodes) weights.set(n.id, new Map());

  for (const e of edges) {
    if (!weights.has(e.from_node) || !weights.has(e.to_node)) continue;
    const w = e.weight ?? 0.5;
    weights.get(e.from_node)!.set(e.to_node, (weights.get(e.from_node)!.get(e.to_node) ?? 0) + w);
    weights.get(e.to_node)!.set(e.from_node, (weights.get(e.to_node)!.get(e.from_node) ?? 0) + w);
  }

  // Initialize: each node in its own community
  const community = new Map<string, string>(nodes.map((n) => [n.id, n.id]));

  // Compute total edge weight
  let m = 0;
  for (const e of edges) m += e.weight ?? 0.5;
  if (m === 0) return community; // no edges → each node is its own community

  // Node degree (sum of weights)
  const degree = new Map<string, number>();
  for (const n of nodes) {
    let d = 0;
    for (const w of (weights.get(n.id) ?? new Map()).values()) d += w;
    degree.set(n.id, d);
  }

  // Single pass: for each node, move to the neighbor community with highest modularity gain
  let improved = true;
  let iterations = 0;
  while (improved && iterations < 20) {
    improved = false;
    iterations++;
    for (const n of nodes) {
      const currentCommunity = community.get(n.id)!;
      const neighborWeights = weights.get(n.id) ?? new Map<string, number>();

      // Compute sum_in for each neighboring community
      const commWeightSum = new Map<string, number>();
      for (const [neighbor, w] of neighborWeights) {
        const c = community.get(neighbor)!;
        commWeightSum.set(c, (commWeightSum.get(c) ?? 0) + w);
      }

      // Compute sum of degrees in each community
      const commDegreeSum = new Map<string, number>();
      for (const [id, c] of community) {
        commDegreeSum.set(c, (commDegreeSum.get(c) ?? 0) + (degree.get(id) ?? 0));
      }

      // Find best community (highest delta Q gain)
      let bestCommunity = currentCommunity;
      let bestGain = 0;
      const ki = degree.get(n.id) ?? 0;

      for (const [c, kin] of commWeightSum) {
        const sumTot = commDegreeSum.get(c) ?? 0;
        const deltaQ = kin / m - (sumTot * ki) / (2 * m * m);
        if (deltaQ > bestGain) {
          bestGain = deltaQ;
          bestCommunity = c;
        }
      }

      if (bestCommunity !== currentCommunity) {
        community.set(n.id, bestCommunity);
        improved = true;
      }
    }
  }

  return community;
}
