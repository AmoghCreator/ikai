import type { Edge } from '../schema/types.js';

export interface MissingBacklinkResult {
  from: string;
  to: string;
  suggested_type: string;
}

/**
 * Missing backlink detector — T053
 * For each derived_from edge, verify reverse supports or mentions edge exists.
 */
export function detectMissingBacklinks(edges: Edge[]): MissingBacklinkResult[] {
  const edgePairs = new Set<string>();
  for (const edge of edges) {
    edgePairs.add(`${edge.from_node}:${edge.to_node}:${edge.type}`);
  }

  const missing: MissingBacklinkResult[] = [];
  for (const edge of edges) {
    if (edge.type === 'derived_from') {
      // Expect a reverse "supports" or "mentions" from to_node back to from_node
      const hasSupports = edgePairs.has(`${edge.to_node}:${edge.from_node}:supports`);
      const hasMentions = edgePairs.has(`${edge.to_node}:${edge.from_node}:mentions`);
      if (!hasSupports && !hasMentions) {
        missing.push({
          from: edge.from_node,
          to: edge.to_node,
          suggested_type: 'supports',
        });
      }
    }
  }
  return missing;
}
