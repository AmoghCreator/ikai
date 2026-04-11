import { Command } from 'commander';
import { createClient } from '@supabase/supabase-js';
import { createHmac } from 'crypto';
import { OutputFormatter } from '../output/formatter.js';
import { saveAuth, clearAuth, loadAuth } from '../auth/token.js';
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
  const auth = program.command('auth').description('Authentication commands');

  auth
    .command('login')
    .description('Authenticate with GitHub or Google via Supabase OAuth')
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

  auth
    .command('logout')
    .description('Clear stored authentication tokens')
    .option('--json', 'Output as JSON')
    .action((opts: { json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      clearAuth();
      fmt.success({ message: 'Logged out successfully.' });
    });

  auth
    .command('status')
    .description('Show current authentication status')
    .option('--json', 'Output as JSON')
    .action((opts: { json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      const authData = loadAuth();

      if (!authData || !authData.access_token) {
        fmt.success({
          authenticated: false,
          provider: null,
          username: null,
          namespace_root: null,
          namespaces_owned: [],
        });
        return;
      }

      fmt.success({
        authenticated: true,
        provider: authData.provider,
        username: authData.username,
        namespace_root: authData.namespace_root,
        namespaces_owned: [`${authData.namespace_root}/`],
      });
    });
}
