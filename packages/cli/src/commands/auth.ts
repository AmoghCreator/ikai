import { Command } from 'commander';
import { createClient } from '@supabase/supabase-js';
import { createHmac } from 'crypto';
import { OutputFormatter } from '../output/formatter.js';
import { saveAuth, clearAuth, loadAuth } from '../auth/token.js';
import { resolveIdentity, saveIdentity, isIdentityConfigured, getIdentityFilePath } from '../auth/identity.js';
import { getConfig } from '../config.js';

const SUPABASE_LOCAL_JWT_SECRET = 'super-secret-jwt-token-with-at-least-32-characters-long';

function makeDevJwt(username: string): string {
  const b64 = (obj: object) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const header = b64({ alg: 'HS256', typ: 'JWT' });
  const payload = b64({
    iss: 'supabase-demo',
    role: 'authenticated',
    sub: '00000000-0000-0000-0000-000000000001',
    preferred_username: username,
    exp: 9999999999,
  });
  const sig = createHmac('sha256', SUPABASE_LOCAL_JWT_SECRET)
    .update(`${header}.${payload}`)
    .digest('base64url');
  return `${header}.${payload}.${sig}`;
}

export function registerAuthCommands(program: Command): void {
  const auth = program.command('auth').description('Identity and authentication commands');

  // ── ikai auth status — show local identity + remote auth ──────────────────
  auth
    .command('status')
    .description('Show current identity and authentication status')
    .option('--json', 'Output as JSON')
    .action((opts: { json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      const identity = resolveIdentity();
      const authData = loadAuth();
      const remoteAuthenticated = !!(authData?.access_token);

      fmt.success({
        identity: {
          username: identity.username,
          email: identity.email,
          configured: isIdentityConfigured(),
          config_file: getIdentityFilePath(),
        },
        remote: remoteAuthenticated ? {
          authenticated: true,
          provider: authData!.provider,
          username: authData!.username,
          namespace_root: authData!.namespace_root,
        } : {
          authenticated: false,
        },
      });
    });

  // ── ikai auth login — remote OAuth (opt-in) ───────────────────────────────
  auth
    .command('login')
    .description('Authenticate with a remote store (required for push/pull/federation)')
    .option('--provider <provider>', 'OAuth provider (github | google)', 'github')
    .option('--dev [username]', 'Write a local dev token without OAuth (local testing only)')
    .action(async (opts: { provider: string; dev?: string | boolean }) => {
      const fmt = new OutputFormatter(false);

      if (opts.dev !== undefined) {
        const username = typeof opts.dev === 'string' && opts.dev ? opts.dev : 'devuser';
        const { saveAuth } = await import('../auth/token.js');
        saveAuth({
          access_token: makeDevJwt(username),
          refresh_token: 'dev-refresh',
          provider: 'dev',
          username,
          namespace_root: `@${username}`,
        });
        fmt.success({ message: `Logged in as @${username} (dev mode, JWT signed with local Supabase secret).` });
        return;
      }

      const config = await getConfig();
      if (!config) {
        fmt.error('NO_REMOTE', 'No remote configured. Set SUPABASE_URL and SUPABASE_ANON_KEY, or save credentials with: ikai remote add <name> <url> <key>');
        return;
      }

      const supabase = createClient(config.supabaseUrl, config.supabaseAnonKey);

      const provider = opts.provider === 'google' ? 'google' : 'github';
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: 'http://localhost:54321/auth/callback',
        },
      });

      if (error) {
        fmt.error('AUTH_REQUIRED', error.message);
        return;
      }

      if (data.url) {
        process.stdout.write(`\nOpen this URL to authenticate:\n${data.url}\n\n`);
        process.stdout.write('After authenticating, run: ikai auth status\n');
      }
    });

  // ── ikai auth logout — clear remote tokens ────────────────────────────────
  auth
    .command('logout')
    .description('Clear stored remote authentication tokens')
    .option('--json', 'Output as JSON')
    .action((opts: { json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      clearAuth();
      fmt.success({ message: 'Remote authentication cleared. Local identity unchanged.' });
    });
}
