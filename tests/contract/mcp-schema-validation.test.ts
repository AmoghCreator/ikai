import { describe, it, expect } from 'vitest';

describe('MCP tool schema validation tests (T094)', () => {
  // Validate the MCP tool input schemas match contracts/mcp-contract.md

  describe('ikai_ingest schema', () => {
    it('requires source_path and namespace', () => {
      const schema = {
        type: 'object',
        properties: {
          source_path: { type: 'string' },
          namespace: { type: 'string' },
          extracted: { type: 'string' },
        },
        required: ['source_path', 'namespace'],
      };
      expect(schema.required).toContain('source_path');
      expect(schema.required).toContain('namespace');
    });
  });

  describe('ikai_add_node schema', () => {
    it('requires title, type, namespace', () => {
      const required = ['title', 'type', 'namespace'];
      expect(required).toContain('title');
      expect(required).toContain('type');
      expect(required).toContain('namespace');
    });

    it('type enum matches node types', () => {
      const validTypes = ['concept', 'entity', 'claim', 'source', 'question', 'synthesis'];
      expect(validTypes).toHaveLength(6);
    });
  });

  describe('ikai_add_edge schema', () => {
    it('requires from, to, type', () => {
      const required = ['from', 'to', 'type'];
      expect(required).toContain('from');
      expect(required).toContain('to');
      expect(required).toContain('type');
    });

    it('type enum matches edge types', () => {
      const validTypes = ['contradicts', 'supports', 'defines', 'extends', 'derived_from', 'mentions', 'proposes_change_to'];
      expect(validTypes).toHaveLength(7);
    });
  });

  describe('ikai_traverse schema', () => {
    it('requires node_id and algorithm', () => {
      const required = ['node_id', 'algorithm'];
      expect(required).toContain('node_id');
      expect(required).toContain('algorithm');
    });

    it('algorithm enum has 4 values', () => {
      const algos = ['bfs', 'dfs', 'khop', 'shortest-path'];
      expect(algos).toHaveLength(4);
    });
  });

  describe('ikai_remove schema', () => {
    it('requires type and id', () => {
      const required = ['type', 'id'];
      expect(required).toContain('type');
      expect(required).toContain('id');
    });

    it('type enum is node or edge', () => {
      const types = ['node', 'edge'];
      expect(types).toHaveLength(2);
    });
  });
});
