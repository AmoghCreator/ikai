import { describe, it, expect } from 'vitest';
import { existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '../..');

/**
 * T097: quickstart.md setup verification
 * Automated check that required project files exist.
 */
describe('Setup verification (T097)', () => {
  it('pnpm-workspace.yaml exists', () => {
    expect(existsSync(join(repoRoot, 'pnpm-workspace.yaml'))).toBe(true);
  });

  it('tsconfig.base.json exists', () => {
    expect(existsSync(join(repoRoot, 'tsconfig.base.json'))).toBe(true);
  });

  it('packages/cli/package.json exists', () => {
    expect(existsSync(join(repoRoot, 'packages/cli/package.json'))).toBe(true);
  });

  it('packages/mcp-server/package.json exists', () => {
    expect(existsSync(join(repoRoot, 'packages/mcp-server/package.json'))).toBe(true);
  });

  it('packages/cloud-api/migrations/0004_rls.sql exists', () => {
    expect(existsSync(join(repoRoot, 'packages/cloud-api/migrations/0004_rls.sql'))).toBe(true);
  });

  it('all automation scripts exist', () => {
    expect(existsSync(join(repoRoot, 'scripts/bash/ingest-pipeline.sh'))).toBe(true);
    expect(existsSync(join(repoRoot, 'scripts/bash/health-check.sh'))).toBe(true);
    expect(existsSync(join(repoRoot, 'scripts/bash/sync-and-review.sh'))).toBe(true);
  });
});
