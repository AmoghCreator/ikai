import type { Node } from '../schema/types.js';
import type { AdjacencyList } from '../graph/adjacency.js';

export interface OrphanResult {
  node_id: string;
  title: string;
  suggestion: string;
}

/**
 * Orphan detection — T051
 * Nodes with degree 0 (no incoming or outgoing edges).
 */
export function detectOrphans(adj: AdjacencyList): OrphanResult[] {
  const orphans: OrphanResult[] = [];
  for (const [id, node] of adj.nodeMap) {
    const deg =
      (adj.outEdges.get(id)?.length ?? 0) + (adj.inEdges.get(id)?.length ?? 0);
    if (deg === 0) {
      orphans.push({
        node_id: id,
        title: node.title,
        suggestion: `Connect "${node.title}" to related nodes or remove if obsolete.`,
      });
    }
  }
  return orphans;
}
