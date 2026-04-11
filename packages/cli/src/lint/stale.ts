import type { Node } from '../schema/types.js';

const MS_PER_DAY = 86400 * 1000;
const STALE_THRESHOLD_DAYS = 180;

export interface StaleResult {
  node_id: string;
  days_since_update: number;
}

/**
 * Stale node detector — T052
 * Flags nodes where last_confirmed_at is older than STALE_THRESHOLD_DAYS.
 * Uses last_confirmed_at (NOT updated_at) per FR-020.
 */
export function detectStaleNodes(nodes: Node[], now: Date = new Date()): StaleResult[] {
  const stale: StaleResult[] = [];
  for (const node of nodes) {
    const lastConfirmed = new Date(node.last_confirmed_at);
    const daysSince = Math.floor((now.getTime() - lastConfirmed.getTime()) / MS_PER_DAY);
    if (daysSince >= STALE_THRESHOLD_DAYS) {
      stale.push({ node_id: node.id, days_since_update: daysSince });
    }
  }
  return stale;
}
