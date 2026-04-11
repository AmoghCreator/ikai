import type { Node } from '../schema/types.js';

export interface DedupCandidate {
  existing_id: string;
  existing_title: string;
  similarity: number;
}

/**
 * Title pre-filter dedup utility — T030
 * Given a title, query the (namespace, title) index and return candidate matches.
 * Uses simple normalized string similarity (Jaccard on word sets).
 */
export function computeTitleSimilarity(a: string, b: string): number {
  const normalize = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .split(/\s+/)
      .filter(Boolean);

  const wordsA = new Set(normalize(a));
  const wordsB = new Set(normalize(b));

  if (wordsA.size === 0 && wordsB.size === 0) return 1.0;
  if (wordsA.size === 0 || wordsB.size === 0) return 0.0;

  let intersection = 0;
  for (const w of wordsA) {
    if (wordsB.has(w)) intersection++;
  }

  const union = wordsA.size + wordsB.size - intersection;
  return intersection / union;
}

/**
 * Find dedup candidates from existing nodes by title similarity.
 * Returns candidates with similarity > 0.5, ranked by similarity descending.
 * Section nodes are exempt — generic headings legitimately recur across sources.
 */
export async function findDedupCandidates(
  namespace: string,
  proposedTitle: string,
  existingNodes: Node[],
  threshold: number = 0.5,
  proposedType?: Node['type'],
): Promise<DedupCandidate[]> {
  // Section nodes are unique to their source document — skip dedup entirely.
  if (proposedType === 'section') return [];

  const candidates: DedupCandidate[] = [];

  for (const node of existingNodes) {
    if (node.namespace !== namespace) continue;
    // Never flag existing section nodes as dedup candidates for non-section proposals.
    if (node.type === 'section') continue;
    const sim = computeTitleSimilarity(proposedTitle, node.title);
    if (sim >= threshold) {
      candidates.push({
        existing_id: node.id,
        existing_title: node.title,
        similarity: sim,
      });
    }
  }

  return candidates.sort((a, b) => b.similarity - a.similarity);
}
