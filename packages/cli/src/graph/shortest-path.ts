import type { Edge } from '../schema/types.js';
import type { AdjacencyList } from './adjacency.js';
import type { TraversalNode } from './bfs.js';

/**
 * Bidirectional shortest-path — T042
 */
export function shortestPath(
  adj: AdjacencyList,
  fromId: string,
  toId: string,
): { nodes: TraversalNode[]; edges: Edge[] } | null {
  if (fromId === toId) {
    const node = adj.nodeMap.get(fromId);
    if (!node) return null;
    return {
      nodes: [{ id: node.id, title: node.title, type: node.type, namespace: node.namespace, hop: 0 }],
      edges: [],
    };
  }

  // BFS from both ends
  const fwdVisited = new Map<string, { prev: string | null; edge: Edge | null }>([[fromId, { prev: null, edge: null }]]);
  const bwdVisited = new Map<string, { prev: string | null; edge: Edge | null }>([[toId, { prev: null, edge: null }]]);

  let fwdQueue = [fromId];
  let bwdQueue = [toId];
  let meetingPoint: string | null = null;

  while (fwdQueue.length > 0 || bwdQueue.length > 0) {
    // Forward step
    const nextFwd: string[] = [];
    for (const id of fwdQueue) {
      const edges = [...(adj.outEdges.get(id) ?? []), ...(adj.inEdges.get(id) ?? [])];
      for (const edge of edges) {
        const neighbor = edge.from_node === id ? edge.to_node : edge.from_node;
        if (!fwdVisited.has(neighbor)) {
          fwdVisited.set(neighbor, { prev: id, edge });
          nextFwd.push(neighbor);
          if (bwdVisited.has(neighbor)) {
            meetingPoint = neighbor;
            break;
          }
        }
      }
      if (meetingPoint) break;
    }
    if (meetingPoint) break;
    fwdQueue = nextFwd;

    // Backward step
    const nextBwd: string[] = [];
    for (const id of bwdQueue) {
      const edges = [...(adj.outEdges.get(id) ?? []), ...(adj.inEdges.get(id) ?? [])];
      for (const edge of edges) {
        const neighbor = edge.from_node === id ? edge.to_node : edge.from_node;
        if (!bwdVisited.has(neighbor)) {
          bwdVisited.set(neighbor, { prev: id, edge });
          nextBwd.push(neighbor);
          if (fwdVisited.has(neighbor)) {
            meetingPoint = neighbor;
            break;
          }
        }
      }
      if (meetingPoint) break;
    }
    if (meetingPoint) break;
    bwdQueue = nextBwd;

    if (fwdQueue.length === 0 && bwdQueue.length === 0) break;
  }

  if (!meetingPoint) return null;

  // Reconstruct path
  const pathNodes: string[] = [];
  const pathEdges: Edge[] = [];

  // Forward path: fromId → meeting
  let cur: string | null = meetingPoint;
  const fwdPath: string[] = [];
  while (cur !== null) {
    fwdPath.unshift(cur);
    const entry = fwdVisited.get(cur);
    if (entry?.edge) pathEdges.unshift(entry.edge);
    cur = entry?.prev ?? null;
  }

  // Backward path: meeting → toId
  let cur2: string | null = meetingPoint;
  const bwdPath: string[] = [];
  while (cur2 !== null) {
    const entry = bwdVisited.get(cur2);
    if (cur2 !== meetingPoint) bwdPath.push(cur2);
    if (entry?.edge) pathEdges.push(entry.edge);
    cur2 = entry?.prev ?? null;
  }

  const fullPath = [...fwdPath, ...bwdPath];

  const resultNodes: TraversalNode[] = fullPath.map((id, hop) => {
    const node = adj.nodeMap.get(id);
    return node
      ? { id: node.id, title: node.title, type: node.type, namespace: node.namespace, hop }
      : { id, title: id, type: 'unknown', namespace: '', hop };
  });

  return { nodes: resultNodes, edges: pathEdges };
}
