import { readFileSync, copyFileSync, mkdirSync, existsSync, readdirSync } from 'fs';
import { join, basename } from 'path';
import { createHash } from 'crypto';

/**
 * Copy a local source file to .ikai/sources/.
 * Returns the relative storage path.
 */
export function copySourceToStore(sourcePath: string, ikaiDir: string): string {
  const sourcesDir = join(ikaiDir, 'sources');
  mkdirSync(sourcesDir, { recursive: true });

  const filename = basename(sourcePath);
  const destPath = join(sourcesDir, filename);

  // If file already exists with same content, skip copy
  if (existsSync(destPath)) {
    const existingHash = hashFile(destPath);
    const newHash = hashFile(sourcePath);
    if (existingHash === newHash) {
      return `.ikai/sources/${filename}`;
    }
    // Different content — add numeric suffix
    const deduped = dedupeFilename(filename, sourcesDir);
    copyFileSync(sourcePath, join(sourcesDir, deduped));
    return `.ikai/sources/${deduped}`;
  }

  copyFileSync(sourcePath, destPath);
  return `.ikai/sources/${filename}`;
}

/**
 * Compute SHA-256 hash of a file's content.
 */
export function hashFile(filePath: string): string {
  const content = readFileSync(filePath, 'utf-8');
  return createHash('sha256').update(content).digest('hex');
}

/**
 * List all sources in .ikai/sources/.
 */
export function listSources(ikaiDir: string): string[] {
  const sourcesDir = join(ikaiDir, 'sources');
  if (!existsSync(sourcesDir)) return [];
  return readdirSync(sourcesDir).sort();
}

/**
 * Check if a source already exists by content hash.
 */
export function sourceExistsByHash(ikaiDir: string, contentHash: string): boolean {
  const sourcesDir = join(ikaiDir, 'sources');
  if (!existsSync(sourcesDir)) return false;

  for (const file of readdirSync(sourcesDir)) {
    if (hashFile(join(sourcesDir, file)) === contentHash) return true;
  }
  return false;
}

function dedupeFilename(filename: string, dir: string): string {
  const ext = filename.includes('.') ? filename.slice(filename.lastIndexOf('.')) : '';
  const base = filename.includes('.') ? filename.slice(0, filename.lastIndexOf('.')) : filename;

  let suffix = 1;
  let candidate = `${base}-${suffix}${ext}`;
  while (existsSync(join(dir, candidate))) {
    suffix++;
    candidate = `${base}-${suffix}${ext}`;
  }
  return candidate;
}
