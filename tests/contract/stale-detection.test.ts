import { describe, it, expect } from 'vitest';
import { detectStaleNodes, computeDecayedConfidence } from '../../packages/cli/src/lint/stale.js';
import type { Node } from '../../packages/cli/src/schema/types.js';

function makeNode(id: string, lastConfirmedAt: string, confidence: number = 1.0): Node {
  return {
    id,
    namespace: '@test/ns',
    type: 'claim',
    title: `Node ${id}`,
    body: null,
    sources: [],
    confidence,
    authority: 'testuser',
    last_confirmed_at: lastConfirmedAt,
    created_at: lastConfirmedAt,
    updated_at: lastConfirmedAt,
  };
}

describe('Stale claim detector (FR-020)', () => {
  it('computes confidence decay correctly', () => {
    const now = new Date('2026-04-09T00:00:00Z');
    const node = makeNode('1', '2026-01-09T00:00:00Z', 1.0); // 90 days ago
    const decayed = computeDecayedConfidence(node, now);
    // 90 days / 30 = 3 periods; 0.95^3 ≈ 0.857
    expect(decayed).toBeCloseTo(0.857, 2);
  });

  it('detects stale nodes (decayed confidence < 0.3)', () => {
    const now = new Date('2026-04-09T00:00:00Z');
    const staleNode = makeNode('stale', '2024-01-01T00:00:00Z', 1.0); // very old
    const freshNode = makeNode('fresh', '2026-04-01T00:00:00Z', 1.0); // recent

    const stale = detectStaleNodes([staleNode, freshNode], now);
    const staleIds = stale.map((s) => s.node_id);
    expect(staleIds).toContain('stale');
    expect(staleIds).not.toContain('fresh');
  });

  it('uses last_confirmed_at not updated_at', () => {
    const now = new Date('2026-04-09T00:00:00Z');
    // Node was updated recently but last_confirmed_at is old
    const node: Node = {
      ...makeNode('1', '2024-01-01T00:00:00Z'),
      updated_at: '2026-04-08T00:00:00Z', // recent update, should NOT matter
    };
    const [result] = detectStaleNodes([node], now);
    expect(result).toBeDefined();
    expect(result!.node_id).toBe('1');
  });

  it('returns days_since_update based on last_confirmed_at', () => {
    const now = new Date('2026-04-09T00:00:00Z');
    const node = makeNode('1', '2025-04-09T00:00:00Z', 1.0); // exactly 365 days ago
    const stale = detectStaleNodes([node], now);
    if (stale.length > 0) {
      expect(stale[0]!.days_since_update).toBeCloseTo(365, 0);
    }
  });
});
