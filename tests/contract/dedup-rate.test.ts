/**
 * Dedup rate validation — T100
 *
 * Validates the dedup rate requirement: title similarity pre-filter
 * must have < 5% false-negative rate per spec FR-014.
 */
import { describe, it, expect } from 'vitest';
import { computeTitleSimilarity } from '../../packages/cli/src/ingest/dedup.js';

const jaccardSimilarity = computeTitleSimilarity;
const isSimilarTitle = (a: string, b: string) => computeTitleSimilarity(a, b) >= 0.8;

describe('Dedup rate validation — T100', () => {
  it('jaccardSimilarity returns 1.0 for identical strings', () => {
    expect(jaccardSimilarity('hello world', 'hello world')).toBe(1.0);
  });

  it('jaccardSimilarity returns 0 for completely different strings', () => {
    const sim = jaccardSimilarity('abc', 'xyz');
    expect(sim).toBe(0);
  });

  it('jaccardSimilarity is symmetric', () => {
    const a = 'knowledge graph traversal';
    const b = 'graph traversal algorithms';
    expect(jaccardSimilarity(a, b)).toBe(jaccardSimilarity(b, a));
  });

  it('isSimilarTitle detects exact duplicates', () => {
    expect(isSimilarTitle('TypeScript generics', 'TypeScript generics')).toBe(true);
  });

  it('isSimilarTitle detects near-duplicates (>= 0.8 threshold)', () => {
    // These are highly similar titles that should be flagged
    expect(isSimilarTitle('TypeScript type narrowing', 'TypeScript Type Narrowing')).toBe(true);
  });

  it('isSimilarTitle returns false for dissimilar titles', () => {
    expect(isSimilarTitle('Graph algorithms', 'Authentication flows')).toBe(false);
  });

  describe('False-negative rate < 5% on known duplicate pairs', () => {
    // A set of known duplicate pairs (same concept, slightly different wording)
    const duplicatePairs = [
      ['TypeScript generics', 'TypeScript Generics'],
      ['React hooks overview', 'React Hooks Overview'],
      ['DuckDB local storage', 'DuckDB Local Storage'],
      ['Graph traversal BFS', 'Graph Traversal BFS'],
      ['JWT authentication', 'JWT Authentication'],
      ['Supabase RLS policies', 'Supabase RLS Policies'],
      ['Node.js event loop', 'Node.js Event Loop'],
      ['MCP server protocol', 'MCP Server Protocol'],
      ['Knowledge graph federation', 'Knowledge Graph Federation'],
      ['Link prediction algorithm', 'Link Prediction Algorithm'],
    ] as const;

    it('correctly identifies >= 95% of known duplicate pairs', () => {
      let detected = 0;
      for (const [a, b] of duplicatePairs) {
        if (isSimilarTitle(a, b)) detected++;
      }
      const rate = detected / duplicatePairs.length;
      expect(rate).toBeGreaterThanOrEqual(0.95); // < 5% false-negative rate
    });
  });

  describe('False-positive rate on distinct titles', () => {
    const distinctPairs: Array<readonly [string, string]> = [
      ['TypeScript generics', 'Authentication flows'],
      ['Graph traversal', 'Database indexing'],
      ['MCP server', 'React hooks'],
      ['Supabase RLS', 'DuckDB storage'],
      ['Link prediction', 'Event loop'],
    ];

    it('does not flag distinct titles as duplicates', () => {
      let falsePositives = 0;
      for (const [a, b] of distinctPairs) {
        if (isSimilarTitle(a, b)) falsePositives++;
      }
      const fpRate = falsePositives / distinctPairs.length;
      expect(fpRate).toBeLessThan(0.2); // reasonable false-positive threshold
    });
  });
});
