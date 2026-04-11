import type { Edge } from '../schema/types.js';
import type { AdjacencyList } from './adjacency.js';
import type { TraversalNode } from './bfs.js';

interface HeapNode {
  id: string;
  dist: number;
}

/**
 * Min-heap for Dijkstra
 */
class MinHeap {
  private heap: HeapNode[] = [];

  push(item: HeapNode): void {
    this.heap.push(item);
    this.bubbleUp(this.heap.length - 1);
  }

  pop(): HeapNode | undefined {
    if (this.heap.length === 0) return undefined;
    const top = this.heap[0]!;
    const last = this.heap.pop()!;
    if (this.heap.length > 0) {
      this.heap[0] = last;
      this.sinkDown(0);
    }
    return top;
  }

  get size(): number { return this.heap.length; }

  private bubbleUp(i: number): void {
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.heap[parent]!.dist <= this.heap[i]!.dist) break;
      [this.heap[parent], this.heap[i]] = [this.heap[i]!, this.heap[parent]!];
      i = parent;
    }
  }

  private sinkDown(i: number): void {
    const n = this.heap.length;
    while (true) {
      let smallest = i;
      const l = 2 * i + 1;
      const r = 2 * i + 2;
      if (l < n && this.heap[l]!.dist < this.heap[smallest]!.dist) smallest = l;
      if (r < n && this.heap[r]!.dist < this.heap[smallest]!.dist) smallest = r;
      if (smallest === i) break;
      [this.heap[i], this.heap[smallest]] = [this.heap[smallest]!, this.heap[i]!];
      i = smallest;
    }
  }
}

/**
 * Dijkstra's weighted shortest path — uses edge.weight as cost.
 *
 * direction: 'outbound' follows from_node→to_node,
 *            'inbound' follows to_node→from_node,
 *            'both' treats all edges as undirected.
 *
 * Returns { nodes, edges, total_weight } or null if no path exists.
 */
export function dijkstra(
  adj: AdjacencyList,
  fromId: string,
  toId: string,
  direction: 'inbound' | 'outbound' | 'both' = 'both',
): { nodes: TraversalNode[]; edges: Edge[]; total_weight: number } | null {
  if (!adj.nodeMap.has(fromId) || !adj.nodeMap.has(toId)) return null;
  if (fromId === toId) {
    const node = adj.nodeMap.get(fromId)!;
    return {
      nodes: [{ id: node.id, title: node.title, type: node.type, namespace: node.namespace, hop: 0 }],
      edges: [],
      total_weight: 0,
    };
  }

  const dist = new Map<string, number>();
  const prev = new Map<string, { nodeId: string; edge: Edge } | null>();

  for (const id of adj.nodeMap.keys()) {
    dist.set(id, Infinity);
  }
  dist.set(fromId, 0);
  prev.set(fromId, null);

  const heap = new MinHeap();
  heap.push({ id: fromId, dist: 0 });

  while (heap.size > 0) {
    const { id: u, dist: du } = heap.pop()!;
    if (du > (dist.get(u) ?? Infinity)) continue;
    if (u === toId) break;

    const edgesToCheck: Edge[] = [];
    if (direction === 'outbound' || direction === 'both') {
      edgesToCheck.push(...(adj.outEdges.get(u) ?? []));
    }
    if (direction === 'inbound' || direction === 'both') {
      edgesToCheck.push(...(adj.inEdges.get(u) ?? []));
    }

    for (const edge of edgesToCheck) {
      const v = edge.from_node === u ? edge.to_node : edge.from_node;
      const cost = Math.max(edge.weight ?? 0.5, 0.0001); // weight as cost (higher weight = stronger = shorter effective path)
      // Invert weight: high weight = strong link = low cost
      const edgeCost = 1 / cost;
      const newDist = (dist.get(u) ?? Infinity) + edgeCost;
      if (newDist < (dist.get(v) ?? Infinity)) {
        dist.set(v, newDist);
        prev.set(v, { nodeId: u, edge });
        heap.push({ id: v, dist: newDist });
      }
    }
  }

  if ((dist.get(toId) ?? Infinity) === Infinity) return null;

  // Reconstruct path
  const pathNodeIds: string[] = [];
  const pathEdges: Edge[] = [];
  let cur: string | null = toId;

  while (cur !== null) {
    pathNodeIds.unshift(cur);
    const entry = prev.get(cur);
    if (entry === undefined) break;
    if (entry !== null) {
      pathEdges.unshift(entry.edge);
      cur = entry.nodeId;
    } else {
      cur = null;
    }
  }

  const nodes: TraversalNode[] = pathNodeIds.map((id, hop) => {
    const node = adj.nodeMap.get(id);
    return node
      ? { id: node.id, title: node.title, type: node.type, namespace: node.namespace, hop }
      : { id, title: id, type: 'unknown', namespace: '', hop };
  });

  return { nodes, edges: pathEdges, total_weight: dist.get(toId) ?? 0 };
}
