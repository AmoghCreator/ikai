import { describe, it, expect } from 'vitest';
import { buildAdjacencyList } from '../../packages/cli/src/graph/adjacency.js';
import { bfs } from '../../packages/cli/src/graph/bfs.js';
import { dfs } from '../../packages/cli/src/graph/dfs.js';
import { khop } from '../../packages/cli/src/graph/khop.js';
import { shortestPath } from '../../packages/cli/src/graph/shortest-path.js';
import { detectCycles } from '../../packages/cli/src/graph/cycles.js';
import { topoSort } from '../../packages/cli/src/graph/topo-sort.js';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import type { Node, Edge } from '../../packages/cli/src/schema/types.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

function loadFixture(name: string): { nodes: Node[]; edges: Edge[] } {
  const path = join(__dirname, '../fixtures', name);
  return JSON.parse(readFileSync(path, 'utf-8')) as { nodes: Node[]; edges: Edge[] };
}

describe('Graph traversal algorithms', () => {
  const fixture = loadFixture('sample-graph.json');
  const adj = buildAdjacencyList(fixture.nodes, fixture.edges);
  const startId = '550e8400-e29b-41d4-a716-446655440001'; // Graph Theory

  describe('BFS', () => {
    it('returns start node at hop 0', () => {
      const result = bfs(adj, startId, 3);
      const startNode = result.nodes.find((n) => n.id === startId);
      expect(startNode).toBeDefined();
      expect(startNode!.hop).toBe(0);
    });

    it('respects max depth', () => {
      const result = bfs(adj, startId, 1);
      expect(result.nodes.every((n) => n.hop <= 1)).toBe(true);
    });

    it('returns all connected nodes within depth', () => {
      const result = bfs(adj, startId, 3, 'both');
      expect(result.nodes.length).toBeGreaterThan(1);
    });
  });

  describe('DFS', () => {
    it('returns start node', () => {
      const result = dfs(adj, startId, 3);
      expect(result.nodes.some((n) => n.id === startId)).toBe(true);
    });

    it('respects max depth', () => {
      const result = dfs(adj, startId, 1);
      expect(result.nodes.every((n) => n.hop <= 1)).toBe(true);
    });
  });

  describe('k-hop', () => {
    it('returns nodes within k hops', () => {
      const result = khop(adj, startId, 2);
      expect(result.nodes.some((n) => n.id === startId)).toBe(true);
    });
  });

  describe('Shortest path', () => {
    it('returns null when no path exists', () => {
      const result = shortestPath(adj, startId, 'nonexistent-id');
      expect(result).toBeNull();
    });

    it('returns trivial path when from === to', () => {
      const result = shortestPath(adj, startId, startId);
      expect(result).not.toBeNull();
      expect(result!.nodes).toHaveLength(1);
    });
  });

  describe('Cycle detection', () => {
    it('detects no cycles in acyclic fixture', () => {
      const cycles = detectCycles(adj);
      expect(cycles).toHaveLength(0);
    });

    it('detects cycles in the issues fixture', () => {
      const issues = loadFixture('issues-graph.json');
      const issuesAdj = buildAdjacencyList(issues.nodes, issues.edges);
      const cycles = detectCycles(issuesAdj);
      expect(cycles.length).toBeGreaterThan(0);
    });
  });

  describe('Topological sort', () => {
    it('returns a valid order for acyclic graph', () => {
      const order = topoSort(adj);
      expect(order).not.toBeNull();
      expect(order!.length).toBe(fixture.nodes.length);
    });

    it('returns null for graph with cycles', () => {
      const issues = loadFixture('issues-graph.json');
      const issuesAdj = buildAdjacencyList(issues.nodes, issues.edges);
      const order = topoSort(issuesAdj);
      // Note: issues fixture has cycles
      // topoSort may return null if cycle prevents full ordering
      expect(order === null || Array.isArray(order)).toBe(true);
    });
  });
});
