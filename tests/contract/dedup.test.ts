import { describe, it, expect } from 'vitest';
import { computeTitleSimilarity, findDedupCandidates } from '../../packages/cli/src/ingest/dedup.js';
import type { Node } from '../../packages/cli/src/schema/types.js';

const mockNode = (id: string, title: string, namespace: string): Node => ({
  id,
  namespace,
  type: 'concept',
  title,
  body: null,
  sources: [],
  confidence: 1.0,
  authority: 'testuser',
  last_confirmed_at: '2026-01-01T00:00:00Z',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
});

describe('Dedup utility', () => {
  describe('computeTitleSimilarity', () => {
    it('returns 1.0 for identical titles', () => {
      expect(computeTitleSimilarity('Graph Theory', 'Graph Theory')).toBe(1.0);
    });

    it('returns 0.0 for completely different titles', () => {
      const sim = computeTitleSimilarity('Graph Theory', 'Quantum Physics');
      expect(sim).toBe(0.0);
    });

    it('returns partial similarity for overlapping titles', () => {
      const sim = computeTitleSimilarity('Graph Theory Basics', 'Graph Theory');
      expect(sim).toBeGreaterThan(0.5);
      expect(sim).toBeLessThan(1.0);
    });

    it('is case-insensitive', () => {
      expect(computeTitleSimilarity('graph theory', 'GRAPH THEORY')).toBe(1.0);
    });
  });

  describe('findDedupCandidates', () => {
    it('returns candidates above similarity threshold', async () => {
      const nodes = [
        mockNode('1', 'Graph Theory', '@test/ns'),
        mockNode('2', 'Graph Theory Basics', '@test/ns'),
        mockNode('3', 'Quantum Physics', '@test/ns'),
      ];
      const candidates = await findDedupCandidates('@test/ns', 'Graph Theory', nodes, 0.5);
      expect(candidates.length).toBeGreaterThanOrEqual(1);
      expect(candidates[0]!.existing_title).toBe('Graph Theory');
    });

    it('excludes candidates from different namespaces', async () => {
      const nodes = [mockNode('1', 'Graph Theory', '@other/ns')];
      const candidates = await findDedupCandidates('@test/ns', 'Graph Theory', nodes, 0.5);
      expect(candidates).toHaveLength(0);
    });

    it('returns candidates sorted by similarity descending', async () => {
      const nodes = [
        mockNode('1', 'Graph Theory', '@test/ns'),
        mockNode('2', 'Graph Theory Basics', '@test/ns'),
      ];
      const candidates = await findDedupCandidates('@test/ns', 'Graph Theory', nodes, 0.3);
      if (candidates.length >= 2) {
        expect(candidates[0]!.similarity).toBeGreaterThanOrEqual(candidates[1]!.similarity);
      }
    });
  });
});
