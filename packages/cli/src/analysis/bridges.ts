import type { Node, Edge } from '../schema/types.js';

export interface BridgeEdge {
  edge_id: string;
  from_node: string;
  to_node: string;
  edge_type: string;
  weight: number;
}

/**
 * Bridge edge detection — Tarjan's bridge-finding algorithm (undirected projection).
 *
 * A bridge is an edge whose removal increases the number of connected components.
 * Returns the list of bridge edges.
 */
export function findBridges(nodes: Node[], edges: Edge[]): BridgeEdge[] {
  const ids = nodes.map((n) => n.id);

  // Build undirected adjacency including edge IDs to avoid treating reverse as a back-edge
  const adj = new Map<string, Array<{ neighbor: string; edgeIdx: number }>>(
    ids.map((id) => [id, []]),
  );

  for (let i = 0; i < edges.length; i++) {
    const e = edges[i]!;
    if (!adj.has(e.from_node) || !adj.has(e.to_node)) continue;
    adj.get(e.from_node)!.push({ neighbor: e.to_node, edgeIdx: i });
    adj.get(e.to_node)!.push({ neighbor: e.from_node, edgeIdx: i });
  }

  const disc = new Map<string, number>();
  const low = new Map<string, number>();
  const bridges: BridgeEdge[] = [];
  let timer = 0;

  function dfs(u: string, parentEdgeIdx: number): void {
    disc.set(u, timer);
    low.set(u, timer);
    timer++;

    for (const { neighbor: v, edgeIdx } of adj.get(u) ?? []) {
      // Skip the edge we came from (by edge index, not by node, to handle multigraphs)
      if (edgeIdx === parentEdgeIdx) continue;

      if (!disc.has(v)) {
        dfs(v, edgeIdx);
        low.set(u, Math.min(low.get(u)!, low.get(v)!));

        if (low.get(v)! > disc.get(u)!) {
          const e = edges[edgeIdx]!;
          bridges.push({
            edge_id: e.id,
            from_node: e.from_node,
            to_node: e.to_node,
            edge_type: e.type,
            weight: e.weight ?? 0.5,
          });
        }
      } else {
        low.set(u, Math.min(low.get(u)!, disc.get(v)!));
      }
    }
  }

  for (const id of ids) {
    if (!disc.has(id)) dfs(id, -1);
  }

  return bridges;
}
