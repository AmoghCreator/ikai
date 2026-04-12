import { Command } from 'commander';
import { OutputFormatter } from '../output/formatter.js';
import { requireAuth } from '../auth/token.js';
import { checkAuthority, isWriteAllowed } from '../auth/authority.js';
import { findNamespaceRoot, readNamespaceConfig, getDefaultRemote } from '../local/index.js';
import { pushToRemote } from '../sync/push.js';
import { getStore } from '../index.js';
import { program } from '../index.js';

export function registerPushCommand(prog: Command): void {
  prog
    .command('push')
    .description('Upload local changes to remote')
    .option('--remote <name>', 'Use a specific named remote')
    .option('--dry-run', 'Show what would be pushed without pushing')
    .option('--json', 'Output as JSON')
    .action(async (opts: { remote?: string; dryRun?: boolean; json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      const auth = requireAuth();

      const nsRoot = findNamespaceRoot();
      if (!nsRoot) {
        fmt.error('CONTEXT_FILE_NOT_FOUND', 'Not inside an ikai namespace. Run `ikai init` first.');
        return;
      }

      const config = readNamespaceConfig(nsRoot);
      const remoteName = opts.remote ?? config.remote;
      if (!remoteName) {
        fmt.error('VALIDATION_ERROR', 'No remote configured. Run `ikai remote add <name> <url> <key>` first.');
        return;
      }

      const store = getStore(program);
      if (!store) {
        fmt.error('OFFLINE', 'Store not available. Check your remote configuration.');
        return;
      }

      // Validate write access
      const tier = await checkAuthority(store, auth.username, config.namespace);
      if (!isWriteAllowed(tier)) {
        if (tier === 'READ_ONLY') {
          fmt.error('NAMESPACE_DENIED', `No write access to ${config.namespace}. Use \`ikai propose\` to suggest changes instead.`);
        } else {
          fmt.error('NAMESPACE_DENIED', `No access to namespace ${config.namespace}`);
        }
        return;
      }

      const result = await pushToRemote({
        namespaceRoot: nsRoot,
        store,
        username: auth.username,
        dryRun: opts.dryRun ?? false,
      });

      if (result.created === 0 && result.updated === 0 && result.deleted === 0) {
        if (opts.json) {
          fmt.success({ status: 'ok', message: 'Nothing to push', namespace: config.namespace });
        } else {
          process.stdout.write('Nothing to push. Local and remote are in sync.\n');
        }
        return;
      }

      fmt.success({
        pushed: { created: result.created, updated: result.updated, deleted: result.deleted },
        namespace: result.namespace,
        remote: result.remote,
        dry_run: opts.dryRun ?? false,
      });
    });
}
