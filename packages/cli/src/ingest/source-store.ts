import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { basename } from 'path';
import type { StoreRouter } from '../store/index.js';
import type { RawSource } from '../schema/types.js';

export interface SourceStoreResult {
  source: RawSource;
  was_duplicate: boolean;
}

/**
 * Raw source storage — T032
 * SHA-256 content hash dedup check.
 * Stores file metadata in raw_sources table.
 * (Actual file storage to Supabase Storage is wired here as a stub — the storage_path
 * references the original local path until Supabase Storage bucket is configured.)
 */
export async function storeRawSource(
  store: StoreRouter,
  filePath: string,
  namespace: string,
  actor: string,
): Promise<SourceStoreResult> {
  const content = readFileSync(filePath);
  const contentHash = createHash('sha256').update(content).digest('hex');

  // Dedup check
  const existing = await store.getRawSourceByHash(contentHash);
  if (existing.data) {
    return { source: existing.data, was_duplicate: true };
  }

  // Store metadata (storage_path = local path as placeholder)
  const result = await store.createRawSource({
    namespace,
    filename: basename(filePath),
    content_hash: contentHash,
    storage_path: filePath,
    ingested_by: actor,
  });

  if (!result.data) {
    throw new Error(`Failed to store raw source: ${result.error?.message}`);
  }

  return { source: result.data, was_duplicate: false };
}
