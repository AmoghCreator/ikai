import type { AdjacencyList } from './adjacency.js';
import type { TraversalNode } from './bfs.js';

/**
 * Lowest Common Ancestors of two nodes in a directed graph.
 *
 * Finds all nodes that are ancestors of both `nodeA` and `nodeB`
 * by walking inbound edges (toward roots). A "lowest" common ancestor
 * is one that has no descendant also in the common ancestor set.
 *
 * Returns the LCA nodes. In a DAG there may be multiple LCAs.
 * Returns [] if the two nodes share no common ancestors.
 */
export function lowestCommonAncestors(
  adj: AdjacencyList,
  nodeA: string,
  nodeB: string,
): TraversalNode[] {
  if (!adj.nodeMap.has(nodeA) || !adj.nodeMap.has(nodeB)) return [];

  // Collect all ancestors of a node (inbound BFS), including itself
  function ancestors(startId: string): Map<string, number> {
    const dist = new Map<string, number>();
    const queue: Array<{ id: string; depth: number }> = [{ id: startId, depth: 0 }];
    dist.set(startId, 0);

    while (queue.length > 0) {
      const { id, depth } = queue.shift()!;
      for (const e of adj.inEdges.get(id) ?? []) {
        if (!dist.has(e.from_node)) {
          dist.set(e.from_node, depth + 1);
          queue.push({ id: e.from_node, depth: depth + 1 });
        }
      }
    }

    return dist;
  }

  const ancestorsA = ancestors(nodeA);
  const ancestorsB = ancestors(nodeB);

  // Common ancestors
  const common = new Set<string>();
  for (const id of ancestorsA.keys()) {
    if (ancestorsB.has(id)) common.add(id);
  }

  if (common.size === 0) return [];

  // Filter to "lowest" — remove any ancestor that has another common ancestor as a descendant
  // i.e., keep only those common ancestors X where no other common ancestor Y is reachable from X via outEdges
  // (Y is a "more specific" ancestor of both → X would be higher up)
  const lowest: string[] = [];

  for (const candidate of common) {
    // BFS downward from candidate via outEdges — if we hit another common ancestor, candidate is not lowest
    let isLowest = true;
    const seen = new Set<string>([candidate]);
    const queue: string[] = [candidate];

    while (queue.length > 0) {
      const id = queue.shift()!;
      for (const e of adj.outEdges.get(id) ?? []) {
        if (!seen.has(e.to_node)) {
          seen.add(e.to_node);
          if (common.has(e.to_node)) {
            isLowest = false;
            break;
          }
          queue.push(e.to_node);
        }
      }
      if (!isLowest) break;
    }

    if (isLowest) lowest.push(candidate);
  }

  return lowest.map((id) => {
    const node = adj.nodeMap.get(id);
    return node
      ? { id: node.id, title: node.title, type: node.type, namespace: node.namespace, hop: ancestorsA.get(id) ?? 0 }
      : { id, title: id, type: 'unknown', namespace: '', hop: 0 };
  });
}
