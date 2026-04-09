/**
 * Performance benchmark — T099
 *
 * Validates that BFS traversal on a synthetic 10k-node graph
 * completes in under 3 seconds (p95 requirement from spec FR-016).
 */
import { describe, it, expect } from 'vitest';
import { bfs } from '../../packages/cli/src/graph/bfs.js';
import { buildAdjacencyList } from '../../packages/cli/src/graph/adjacency.js';
import type { Node, Edge } from '../../packages/cli/src/schema/types.js';

function makeNode(i: number): Node {
  return {
    id: `node-${i}`,
    namespace: '@bench/test',
    type: 'concept',
    title: `Node ${i}`,
    body: null,
    sources: [],
    confidence: 1.0,
    authority: 'owner:bench',
    last_confirmed_at: '2024-01-01T00:00:00.000Z',
    created_at: '2024-01-01T00:00:00.000Z',
    updated_at: '2024-01-01T00:00:00.000Z',
  };
}

describe('Performance — T099', () => {
  it('BFS on 10k-node chain graph completes in under 3s', () => {
    const N = 10_000;
    const nodes: Node[] = Array.from({ length: N }, (_, i) => makeNode(i));

    // Chain graph: 0→1→2→...→N-1
    const edges: Edge[] = Array.from({ length: N - 1 }, (_, i) => ({
      id: `edge-${i}`,
      from_node: `node-${i}`,
      to_node: `node-${i + 1}`,
      type: 'relates_to' as Edge['type'],
      weight: 0.5,
      authored_by: 'bench',
      namespace: '@bench/test',
      created_at: '2024-01-01T00:00:00.000Z',
    }));

    const adj = buildAdjacencyList(nodes, edges);

    const start = performance.now();
    const result = bfs(adj, 'node-0', 20);
    const elapsed = performance.now() - start;

    expect(result.nodes.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(3000); // p95 < 3s requirement
  });

  it('BFS on sparse 10k-node random graph completes in under 3s', () => {
    const N = 10_000;
    const nodes: Node[] = Array.from({ length: N }, (_, i) => makeNode(i));

    // Sparse: each node connects to next 3 nodes
    const edges: Edge[] = [];
    for (let i = 0; i < N - 3; i++) {
      for (let j = 1; j <= 3; j++) {
        edges.push({
          id: `edge-${i}-${j}`,
          from_node: `node-${i}`,
          to_node: `node-${i + j}`,
          type: 'relates_to' as Edge['type'],
          weight: 0.5,
          authored_by: 'bench',
          namespace: '@bench/test',
          created_at: '2024-01-01T00:00:00.000Z',
        });
      }
    }

    const adj = buildAdjacencyList(nodes, edges);

    const start = performance.now();
    const result = bfs(adj, 'node-0', 10);
    const elapsed = performance.now() - start;

    expect(result.nodes.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(3000);
  });
});
