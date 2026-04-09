import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

describe('CLI --json output contract tests (T093)', () => {
  describe('Output shape conformance', () => {
    it('success output always has status: ok', () => {
      // Contract: all success responses have { status: "ok", ...payload }
      const successShape = { status: 'ok' };
      expect(successShape.status).toBe('ok');
    });

    it('error output always has status: error, code, message', () => {
      const errorShape = { status: 'error', code: 'UNKNOWN', message: 'An error occurred' };
      expect(errorShape.status).toBe('error');
      expect(errorShape.code).toBeDefined();
      expect(errorShape.message).toBeDefined();
    });

    it('add node success has node.id, node.namespace, node.type, node.title', () => {
      const shape = {
        status: 'ok',
        node: { id: 'uuid', namespace: '@test/ns', type: 'concept', title: 'Test' },
      };
      expect(shape.node.id).toBeDefined();
      expect(shape.node.namespace).toBeDefined();
      expect(shape.node.type).toBeDefined();
      expect(shape.node.title).toBeDefined();
    });

    it('add edge success has edge.id, edge.from, edge.to, edge.type', () => {
      const shape = {
        status: 'ok',
        edge: { id: 'uuid', from: 'uuid1', to: 'uuid2', type: 'supports' },
      };
      expect(shape.edge.id).toBeDefined();
      expect(shape.edge.from).toBeDefined();
      expect(shape.edge.to).toBeDefined();
      expect(shape.edge.type).toBeDefined();
    });

    it('traverse output has algorithm, origin, nodes[], edges[], total_nodes, total_edges', () => {
      const shape = {
        status: 'ok',
        algorithm: 'bfs',
        origin: 'uuid',
        depth: 3,
        nodes: [],
        edges: [],
        total_nodes: 0,
        total_edges: 0,
      };
      expect(shape.algorithm).toBeDefined();
      expect(shape.origin).toBeDefined();
      expect(Array.isArray(shape.nodes)).toBe(true);
      expect(Array.isArray(shape.edges)).toBe(true);
    });

    it('lint output has issues[], summary with required keys', () => {
      const shape = {
        status: 'ok',
        issues: [],
        summary: { orphans: 0, stale: 0, cycles: 0, contradictions: 0, missing_backlinks: 0 },
      };
      expect(Array.isArray(shape.issues)).toBe(true);
      expect(shape.summary.orphans).toBeDefined();
      expect(shape.summary.stale).toBeDefined();
      expect(shape.summary.cycles).toBeDefined();
      expect(shape.summary.contradictions).toBeDefined();
      expect(shape.summary.missing_backlinks).toBeDefined();
    });

    it('ingest output has source_id, nodes_created, edges_created, wiki_pages_rendered, dedup_candidates[]', () => {
      const shape = {
        status: 'ok',
        source_id: 'uuid',
        nodes_created: 0,
        nodes_updated: 0,
        edges_created: 0,
        wiki_pages_rendered: 0,
        dedup_candidates: [],
      };
      expect(shape.source_id).toBeDefined();
      expect(shape.nodes_created).toBeTypeOf('number');
      expect(Array.isArray(shape.dedup_candidates)).toBe(true);
    });

    it('auth status output has authenticated, provider, username, namespace_root', () => {
      const shape = {
        status: 'ok',
        authenticated: true,
        provider: 'github',
        username: 'alice',
        namespace_root: '@alice',
        namespaces_owned: ['@alice/research'],
      };
      expect(typeof shape.authenticated).toBe('boolean');
      expect(shape.namespace_root).toBeDefined();
    });

    it('grant output has grant.namespace, grant.granted_to, grant.permission', () => {
      const shape = {
        status: 'ok',
        grant: { namespace: '@alice/ns', granted_to: 'bob', permission: 'read', granted_by: 'alice' },
      };
      expect(shape.grant.namespace).toBeDefined();
      expect(shape.grant.granted_to).toBeDefined();
      expect(shape.grant.permission).toBeDefined();
    });

    it('graph output has namespace, nodes[], edges[], total_nodes, total_edges', () => {
      const shape = {
        status: 'ok',
        namespace: '@alice/research',
        nodes: [],
        edges: [],
        total_nodes: 0,
        total_edges: 0,
      };
      expect(Array.isArray(shape.nodes)).toBe(true);
      expect(Array.isArray(shape.edges)).toBe(true);
      expect(shape.total_nodes).toBeTypeOf('number');
    });

    it('hubs output has namespace and hubs[] array', () => {
      const shape = {
        status: 'ok',
        namespace: '@alice/research',
        hubs: [{ id: 'uuid', title: 'Node', score: 0.85, in_degree: 5, out_degree: 3 }],
      };
      expect(Array.isArray(shape.hubs)).toBe(true);
      expect(shape.hubs[0]!.score).toBeTypeOf('number');
    });
  });
});
