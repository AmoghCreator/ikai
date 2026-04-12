import { Command } from 'commander';
import { findNamespaceRoot, readNamespaceConfig } from '../local/namespace-config.js';
import { getRemote, getDefaultRemote } from '../local/remote-config.js';
import { pullFromRemote } from '../sync/pull.js';
import { loadAuth } from '../auth/token.js';
import { CloudStore } from '../store/cloud.js';

export function registerPullCommand(program: Command): void {
  program
    .command('pull')
    .description('Pull remote changes into the local namespace')
    .option('--remote <name>', 'Remote to pull from (default: namespace remote or default)')
    .option('--force', 'Overwrite conflicting local changes with remote')
    .option('--dry-run', 'Show what would be pulled without applying')
    .option('--json', 'Output as JSON')
    .action(async (options) => {
      const nsRoot = findNamespaceRoot();
      if (!nsRoot) {
        if (options.json) {
          process.stdout.write(JSON.stringify({ error: 'Not inside an ikai namespace. Run `ikai init` first.' }) + '\n');
        } else {
          process.stderr.write('Error: Not inside an ikai namespace. Run `ikai init` first.\n');
        }
        process.exitCode = 1;
        return;
      }

      const auth = loadAuth();
      if (!auth?.access_token) {
        if (options.json) {
          process.stdout.write(JSON.stringify({ error: 'Not authenticated. Run `ikai login` first.' }) + '\n');
        } else {
          process.stderr.write('Error: Not authenticated. Run `ikai login` first.\n');
        }
        process.exitCode = 1;
        return;
      }

      const config = readNamespaceConfig(nsRoot);
      const rName = options.remote ?? config.remote ?? undefined;
      let remoteUrl: string;
      let remoteKey: string;
      if (rName) {
        const entry = getRemote(rName);
        if (!entry) {
          const msg = `Remote "${rName}" not found. Run \`ikai remote add\` first.`;
          if (options.json) {
            process.stdout.write(JSON.stringify({ error: msg }) + '\n');
          } else {
            process.stderr.write(`Error: ${msg}\n`);
          }
          process.exitCode = 1;
          return;
        }
        remoteUrl = entry.url;
        remoteKey = entry.anon_key;
      } else {
        const def = getDefaultRemote();
        if (!def) {
          if (options.json) {
            process.stdout.write(JSON.stringify({ error: 'No remote configured. Run `ikai remote add` first.' }) + '\n');
          } else {
            process.stderr.write('Error: No remote configured. Run `ikai remote add` first.\n');
          }
          process.exitCode = 1;
          return;
        }
        remoteUrl = def.entry.url;
        remoteKey = def.entry.anon_key;
      }

      const cloud = new CloudStore(remoteUrl, remoteKey, auth.access_token);

      const result = await pullFromRemote({
        namespaceRoot: nsRoot,
        fetchRemoteNodes: (ns) => cloud.listNodesByNamespace(ns),
        fetchRemoteEdges: (ns) => cloud.listEdgesByNamespace(ns),
        force: options.force,
        dryRun: options.dryRun,
      });

      if (options.json) {
        process.stdout.write(JSON.stringify(result, null, 2) + '\n');
        return;
      }

      if (result.conflicts.length > 0 && !result.forced) {
        process.stderr.write(`Conflicts detected (${result.conflicts.length}):\n`);
        for (const c of result.conflicts) {
          process.stderr.write(`  ${c.file} — ${c.localChange} locally, updated remotely at ${c.remoteUpdatedAt}\n`);
        }
        process.stderr.write('\nUse --force to overwrite local changes, or resolve conflicts manually.\n');
        process.exitCode = 1;
        return;
      }

      if (options.dryRun) {
        process.stdout.write(`Would pull: ${result.created} new, ${result.updated} updated\n`);
        return;
      }

      if (result.applied === 0) {
        process.stdout.write('Already up to date.\n');
        return;
      }

      process.stdout.write(`Pulled ${result.applied} changes: ${result.created} created, ${result.updated} updated, ${result.deleted} deleted\n`);
      if (result.forced && result.conflicts.length > 0) {
        process.stdout.write(`  (${result.conflicts.length} conflicts overwritten with --force)\n`);
      }
    });
}
