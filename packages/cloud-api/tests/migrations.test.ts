import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(__dirname, '../migrations');

describe('Supabase migrations smoke test', () => {
  const migrations = [
    '0001_nodes.sql',
    '0002_edges.sql',
    '0003_supporting_tables.sql',
    '0004_rls.sql',
  ];

  it('all migration files exist and are non-empty', () => {
    for (const file of migrations) {
      const content = readFileSync(join(migrationsDir, file), 'utf-8');
      expect(content.trim().length).toBeGreaterThan(0);
    }
  });

  it('nodes migration defines required columns', () => {
    const sql = readFileSync(join(migrationsDir, '0001_nodes.sql'), 'utf-8');
    expect(sql).toContain('last_confirmed_at');
    expect(sql).toContain('namespace');
    expect(sql).toContain('confidence');
    expect(sql).toContain('authority');
  });

  it('edges migration defines unique composite constraint', () => {
    const sql = readFileSync(join(migrationsDir, '0002_edges.sql'), 'utf-8');
    expect(sql).toContain('edges_unique_composite');
    expect(sql).toContain('from_node, to_node, type');
  });

  it('RLS migration enables RLS on all tables', () => {
    const sql = readFileSync(join(migrationsDir, '0004_rls.sql'), 'utf-8');
    const tables = ['nodes', 'edges', 'namespace_grants', 'operation_log', 'raw_sources', 'subscriptions'];
    for (const table of tables) {
      expect(sql).toContain(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
    }
  });
});
