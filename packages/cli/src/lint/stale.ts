import type { Node } from '../schema/types.js';

const CONFIDENCE_DECAY_RATE = 0.95;
const MS_PER_DAY = 86400 * 1000;
const STALE_THRESHOLD = 0.3;

export interface StaleResult {
  node_id: string;
  confidence: number;
  days_since_update: number;
}

/**
 * Stale claim detector — T052
 * Computes confidence(t) = base_confidence × 0.95 ^ (days_since_last_confirmed / 30)
 * Reads last_confirmed_at (NOT updated_at) per FR-020.
 */
export function computeDecayedConfidence(node: Node, now: Date = new Date()): number {
  const lastConfirmed = new Date(node.last_confirmed_at);
  const daysSince = (now.getTime() - lastConfirmed.getTime()) / MS_PER_DAY;
  return node.confidence * Math.pow(CONFIDENCE_DECAY_RATE, daysSince / 30);
}

export function detectStaleNodes(nodes: Node[], now: Date = new Date()): StaleResult[] {
  const stale: StaleResult[] = [];
  for (const node of nodes) {
    const decayed = computeDecayedConfidence(node, now);
    if (decayed < STALE_THRESHOLD) {
      const lastConfirmed = new Date(node.last_confirmed_at);
      const daysSince = Math.floor((now.getTime() - lastConfirmed.getTime()) / MS_PER_DAY);
      stale.push({
        node_id: node.id,
        confidence: parseFloat(decayed.toFixed(4)),
        days_since_update: daysSince,
      });
    }
  }
  return stale;
}
