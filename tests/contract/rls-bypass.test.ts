import { describe, it, expect } from 'vitest';

/**
 * RLS bypass security test — T101
 * Attempts a write directly via Supabase JS client (bypassing CLI) to another user's namespace.
 * Asserts HTTP 403 is returned.
 *
 * NOTE: This test requires a running Supabase instance and valid credentials.
 * Set TEST_SUPABASE_URL and TEST_SUPABASE_ANON_KEY to enable.
 * The test validates the Supabase RLS security boundary at the database level.
 */
describe('RLS bypass security test (T101 / SC-005)', () => {
  const supabaseUrl = process.env['TEST_SUPABASE_URL'];
  const supabaseKey = process.env['TEST_SUPABASE_ANON_KEY'];
  const otherUserJwt = process.env['TEST_OTHER_USER_JWT'];

  it.skipIf(!supabaseUrl || !supabaseKey || !otherUserJwt)(
    'direct Supabase write to another user namespace is rejected',
    async () => {
      const { createClient } = await import('@supabase/supabase-js');
      // Use a JWT for user A trying to write to namespace @userB/secret
      const client = createClient(supabaseUrl!, supabaseKey!);
      await client.auth.setSession({ access_token: otherUserJwt!, refresh_token: '' });

      const { error } = await client.from('nodes').insert({
        namespace: '@otheruser/secret',
        type: 'concept',
        title: 'Unauthorized injection',
        body: 'This should be rejected by RLS',
        sources: [],
        confidence: 1.0,
        authority: 'attacker',
        last_confirmed_at: new Date().toISOString(),
      });

      // RLS should prevent this insert — expect an error
      expect(error).not.toBeNull();
      const message = error?.message ?? '';
      const isRlsError =
        message.includes('row-level security') ||
        message.includes('permission denied') ||
        message.includes('403');
      expect(isRlsError).toBe(true);
    },
  );

  it('contract: RLS policies are defined for all tables in migration 0004', () => {
    // Verify the migration exists and defines policies
    const { readFileSync } = require('fs');
    const { join, dirname } = require('path');
    const { fileURLToPath } = require('url');

    // Read the migration file relative to this test
    const rlsSql = readFileSync(
      join(__dirname, '../../packages/cloud-api/migrations/0004_rls.sql'),
      'utf-8',
    ) as string;

    const tables = ['nodes', 'edges', 'namespace_grants', 'operation_log', 'raw_sources'];
    for (const table of tables) {
      expect(rlsSql).toContain(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
    }
  });
});
