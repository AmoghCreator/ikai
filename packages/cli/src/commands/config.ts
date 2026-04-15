import { Command } from 'commander';
import { OutputFormatter } from '../output/formatter.js';
import { resolveIdentity, saveIdentity, isIdentityConfigured, getIdentityFilePath } from '../auth/identity.js';

export function registerConfigCommand(prog: Command): void {
  const config = prog.command('config').description('Manage ikai configuration');

  config
    .command('set <key> <value>')
    .description('Set a config value (user.name, user.email)')
    .option('--json', 'Output as JSON')
    .action((key: string, value: string, opts: { json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      const identity = resolveIdentity();

      switch (key) {
        case 'user.name':
          saveIdentity({ ...identity, username: value });
          fmt.success({ key, value, file: getIdentityFilePath() });
          break;
        case 'user.email':
          saveIdentity({ ...identity, email: value });
          fmt.success({ key, value, file: getIdentityFilePath() });
          break;
        default:
          fmt.error('VALIDATION_ERROR', `Unknown config key: ${key}. Valid keys: user.name, user.email`);
      }
    });

  config
    .command('get <key>')
    .description('Get a config value')
    .option('--json', 'Output as JSON')
    .action((key: string, opts: { json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      const identity = resolveIdentity();

      switch (key) {
        case 'user.name':
          fmt.success({ key, value: identity.username });
          break;
        case 'user.email':
          fmt.success({ key, value: identity.email });
          break;
        default:
          fmt.error('VALIDATION_ERROR', `Unknown config key: ${key}. Valid keys: user.name, user.email`);
      }
    });

  config
    .command('show')
    .description('Show all configuration')
    .option('--json', 'Output as JSON')
    .action((opts: { json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      const identity = resolveIdentity();
      fmt.success({
        identity: {
          username: identity.username,
          email: identity.email,
          configured: isIdentityConfigured(),
          file: getIdentityFilePath(),
        },
      });
    });
}
