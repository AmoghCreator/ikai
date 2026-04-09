import { Command } from 'commander';
import { createClient } from '@supabase/supabase-js';
import { OutputFormatter } from '../output/formatter.js';
import { saveAuth, clearAuth, loadAuth } from '../auth/token.js';
import { getConfig } from '../config.js';

export function registerAuthCommands(program: Command): void {
  const auth = program.command('auth').description('Authentication commands');

  auth
    .command('login')
    .description('Authenticate with GitHub or Google via Supabase OAuth')
    .option('--provider <provider>', 'OAuth provider (github | google)', 'github')
    .action(async (opts: { provider: string }) => {
      const fmt = new OutputFormatter(false);
      const config = getConfig();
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
