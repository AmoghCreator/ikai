import type { Node, Edge } from '../schema/types.js';

/**
 * Articulation point finder — T078
 *
 * Uses iterative DFS with Tarjan-style low/disc arrays.
 * Returns the set of node IDs that are articulation points (bridge nodes).
 * Operates on the undirected version of the graph.
 */
export function findArticulationPoints(nodes: Node[], edges: Edge[]): Set<string> {
  const ids = nodes.map((n) => n.id);
  const adj = new Map<string, string[]>(ids.map((id) => [id, []]));

  for (const e of edges) {
    if (adj.has(e.from_node) && adj.has(e.to_node)) {
      adj.get(e.from_node)!.push(e.to_node);
      adj.get(e.to_node)!.push(e.from_node);
    }
  }

  const disc = new Map<string, number>();
  const low = new Map<string, number>();
  const parent = new Map<string, string | null>();
  const articulationPoints = new Set<string>();
  let timer = 0;

  function dfs(u: string): void {
    disc.set(u, timer);
    low.set(u, timer);
    timer++;
    let childCount = 0;

    for (const v of adj.get(u) ?? []) {
      if (!disc.has(v)) {
        childCount++;
        parent.set(v, u);
        dfs(v);
        low.set(u, Math.min(low.get(u)!, low.get(v)!));

        // u is an articulation point if:
        // 1. u is root with more than 1 child
        // 2. u is not root and low[v] >= disc[u]
        if (parent.get(u) === undefined && childCount > 1) {
          articulationPoints.add(u);
        }
        if (parent.get(u) !== undefined && low.get(v)! >= disc.get(u)!) {
          articulationPoints.add(u);
        }
      } else if (v !== parent.get(u)) {
        low.set(u, Math.min(low.get(u)!, disc.get(v)!));
      }
    }
  }

  for (const id of ids) {
    if (!disc.has(id)) {
      parent.set(id, undefined as unknown as string);
      dfs(id);
    }
  }

  return articulationPoints;
}
