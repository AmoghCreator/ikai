import { describe, it, expect } from 'vitest';
import { detectStaleNodes } from '../../packages/cli/src/lint/stale.js';
import type { Node } from '../../packages/cli/src/schema/types.js';

function makeNode(id: string, lastConfirmedAt: string): Node {
  return {
    id,
    namespace: '@test/ns',
    type: 'claim',
    title: `Node ${id}`,
    body: null,
    sources: [],
    authority: 'testuser',
    last_confirmed_at: lastConfirmedAt,
    created_at: lastConfirmedAt,
    updated_at: lastConfirmedAt,
  };
}

describe('Stale node detector (FR-020)', () => {
  it('detects nodes older than 180 days as stale', () => {
    const now = new Date('2026-04-09T00:00:00Z');
    const staleNode = makeNode('stale', '2025-09-10T00:00:00Z'); // >180 days ago
    const freshNode = makeNode('fresh', '2026-04-01T00:00:00Z'); // recent

    const stale = detectStaleNodes([staleNode, freshNode], now);
    const staleIds = stale.map((s) => s.node_id);
    expect(staleIds).toContain('stale');
    expect(staleIds).not.toContain('fresh');
  });

  it('does not flag nodes exactly at 179 days', () => {
    const now = new Date('2026-04-09T00:00:00Z');
    const borderNode = makeNode('border', '2025-10-12T00:00:00Z'); // 179 days
    const stale = detectStaleNodes([borderNode], now);
    expect(stale).toHaveLength(0);
  });

  it('uses last_confirmed_at not updated_at', () => {
    const now = new Date('2026-04-09T00:00:00Z');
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
    const node = makeNode('1', '2025-04-09T00:00:00Z'); // exactly 365 days ago
    const stale = detectStaleNodes([node], now);
    expect(stale.length).toBeGreaterThan(0);
    expect(stale[0]!.days_since_update).toBeCloseTo(365, 0);
  });
});
