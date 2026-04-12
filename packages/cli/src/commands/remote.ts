import { Command } from 'commander';
import { addRemote, removeRemote, listRemotes, setDefaultRemote, getDefaultRemote } from '../local/remote-config.js';

export function registerRemoteCommand(program: Command): void {
  const remote = program
    .command('remote')
    .description('Manage remote Supabase connections');

  remote
    .command('add <name> <url> <anon-key>')
    .description('Add a named remote')
    .option('--json', 'Output as JSON')
    .action((name: string, url: string, anonKey: string, options) => {
      addRemote(name, url, anonKey);
      if (options.json) {
        process.stdout.write(JSON.stringify({ name, url, added: true }) + '\n');
      } else {
        const def = getDefaultRemote();
        const isDefault = def?.name === name;
        process.stdout.write(`Added remote "${name}" (${url})${isDefault ? ' [default]' : ''}\n`);
      }
    });

  remote
    .command('list')
    .description('List all configured remotes')
    .option('--json', 'Output as JSON')
    .action((options) => {
      const config = listRemotes();
      const remotes = Object.entries(config.remotes);
      if (options.json) {
        process.stdout.write(JSON.stringify(remotes.map(([name, r]) => ({
          name,
          url: r.url,
          default: name === config.default,
        })), null, 2) + '\n');
        return;
      }
      if (remotes.length === 0) {
        process.stdout.write('No remotes configured. Run `ikai remote add` to add one.\n');
        return;
      }
      for (const [name, r] of remotes) {
        const marker = name === config.default ? ' *' : '';
        const maskedKey = r.anon_key.slice(0, 8) + '...' + r.anon_key.slice(-4);
        process.stdout.write(`  ${name}${marker}  ${r.url}  (key: ${maskedKey})\n`);
      }
    });

  remote
    .command('remove <name>')
    .description('Remove a named remote')
    .option('--json', 'Output as JSON')
    .action((name: string, options) => {
      removeRemote(name);
      if (options.json) {
        process.stdout.write(JSON.stringify({ name, removed: true }) + '\n');
      } else {
        process.stdout.write(`Removed remote "${name}"\n`);
      }
    });

  remote
    .command('set-default <name>')
    .description('Set the default remote')
    .option('--json', 'Output as JSON')
    .action((name: string, options) => {
      setDefaultRemote(name);
      if (options.json) {
        process.stdout.write(JSON.stringify({ name, default: true }) + '\n');
      } else {
        process.stdout.write(`Default remote set to "${name}"\n`);
      }
    });
}
