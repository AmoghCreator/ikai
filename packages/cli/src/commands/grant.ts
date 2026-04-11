import { Command } from 'commander';
import { OutputFormatter } from '../output/formatter.js';
import { requireAuth } from '../auth/token.js';
import { checkAuthority, isWriteAllowed } from '../auth/authority.js';
import { isValidNamespace, namespaceError } from '../schema/validation.js';
import { getStore } from '../index.js';
import { program } from '../index.js';

export function registerGrantCommands(prog: Command): void {
  prog
    .command('grant <namespace>')
    .description('Grant a user access to a namespace you own')
    .requiredOption('--to <username>', 'Username to grant access to')
    .requiredOption('--permission <perm>', 'Permission level: read|write')
    .option('--json', 'Output as JSON')
    .action(async (namespace: string, opts: {
      to: string;
      permission: string;
      json?: boolean;
    }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      const auth = requireAuth();

      if (!isValidNamespace(namespace)) {
        fmt.error('VALIDATION_ERROR', namespaceError(namespace));
        return;
      }
      if (!['read', 'write'].includes(opts.permission)) {
        fmt.error('VALIDATION_ERROR', 'Permission must be read or write');
        return;
      }

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const tier = await checkAuthority(store, auth.username, namespace);
      if (tier !== 'OWNER') {
        fmt.error('NAMESPACE_DENIED', `Only the namespace owner can grant access to ${namespace}`);
        return;
      }

      const result = await store.createGrant({
        namespace,
        granted_to: opts.to,
        permission: opts.permission as 'read' | 'write',
        granted_by: auth.username,
      });

      if (!result.data) {
        fmt.error(result.error?.code ?? 'UNKNOWN', result.error?.message ?? 'Grant failed');
        return;
      }

      fmt.success({
        grant: {
          namespace,
          granted_to: opts.to,
          permission: opts.permission,
          granted_by: auth.username,
        },
      });
    });

  prog
    .command('revoke <namespace>')
    .description('Revoke all permissions for a user on a namespace you own')
    .requiredOption('--from <username>', 'Username to revoke access from')
    .option('--json', 'Output as JSON')
    .action(async (namespace: string, opts: { from: string; json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      const auth = requireAuth();

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const tier = await checkAuthority(store, auth.username, namespace);
      if (tier !== 'OWNER') {
        fmt.error('NAMESPACE_DENIED', `Only the namespace owner can revoke access to ${namespace}`);
        return;
      }

      const result = await store.deleteGrant(namespace, opts.from);
      if (!result.data) {
        fmt.error(result.error?.code ?? 'UNKNOWN', result.error?.message ?? 'Revoke failed');
        return;
      }

      fmt.success({ revoked: { namespace, username: opts.from } });
    });
}
