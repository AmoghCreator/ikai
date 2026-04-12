import { Command } from 'commander';
import { listNamespaces } from '../local/namespace-registry.js';
import { getDefaultRemote } from '../local/remote-config.js';
import { loadAuth } from '../auth/token.js';
import { CloudStore } from '../store/cloud.js';
import { existsSync } from 'fs';
import { OutputFormatter } from '../output/formatter.js';
import { isValidNamespace, namespaceError } from '../schema/validation.js';
import { getStore } from '../index.js';
import { program } from '../index.js';

export function registerNamespacesCommand(prog: Command): void {
  const namespacesCmd = prog
    .command('namespaces')
    .description('List and manage namespaces (local and remote)')
    .option('--local', 'Show only locally cloned namespaces')
    .option('--shared', 'Show only namespaces where you are not the owner')
    .option('--json', 'Output as JSON')
    .action(async (options) => {
      interface NsEntry {
        namespace: string;
        localPath: string | null;
        remote: string | null;
        access: string;
      }

      const entries: NsEntry[] = [];
      const seenNamespaces = new Set<string>();

      // Local namespaces
      const localNs = listNamespaces();
      for (const [ns, entry] of Object.entries(localNs)) {
        const pathExists = existsSync(entry.path);
        entries.push({
          namespace: ns,
          localPath: pathExists ? entry.path : '(missing)',
          remote: null,
          access: 'owner',
        });
        seenNamespaces.add(ns);
      }

      // Remote namespaces (if not --local and authenticated)
      if (!options.local) {
        const auth = loadAuth();
        const remote = getDefaultRemote();
        if (auth?.access_token && remote) {
          try {
            const cloud = new CloudStore(remote.entry.url, remote.entry.anon_key, auth.access_token);
            const nsResult = await cloud.listNamespaces();
            const namespaces = nsResult.data ?? [];

            // Check grants for access level
            const grantMap = new Map<string, string>();
            try {
              const grantsResult = await cloud.getGrantsForUser(auth.username ?? '');
              for (const g of grantsResult.data ?? []) {
                grantMap.set(g.namespace, g.permission);
              }
            } catch {
              // Grants may not be available
            }

            for (const ns of namespaces) {
            }

            for (const ns of namespaces) {
              if (seenNamespaces.has(ns)) {
                // Update existing entry with remote info
                const existing = entries.find((e) => e.namespace === ns);
                if (existing) {
                  existing.remote = remote.name;
                  existing.access = grantMap.get(ns) ?? 'owner';
                }
              } else {
                entries.push({
                  namespace: ns,
                  localPath: null,
                  remote: remote.name,
                  access: grantMap.get(ns) ?? 'owner',
                });
                seenNamespaces.add(ns);
              }
            }
          } catch {
            // Remote unavailable — show local only
          }
        }
      }

      // Apply filters
      let filtered = entries;
      if (options.shared) {
        filtered = filtered.filter((e) => e.access !== 'owner');
      }
      if (options.local) {
        filtered = filtered.filter((e) => e.localPath !== null);
      }

      if (options.json) {
        process.stdout.write(JSON.stringify(filtered, null, 2) + '\n');
        return;
      }

      if (filtered.length === 0) {
        process.stdout.write('No namespaces found.\n');
        return;
      }

      // Table output
      const maxNs = Math.max(10, ...filtered.map((e) => e.namespace.length));
      const maxPath = Math.max(10, ...filtered.map((e) => (e.localPath ?? 'not cloned').length));
      const header = `${'NAMESPACE'.padEnd(maxNs)}  ${'LOCAL PATH'.padEnd(maxPath)}  ${'REMOTE'.padEnd(10)}  ACCESS`;
      process.stdout.write(header + '\n');
      process.stdout.write('-'.repeat(header.length) + '\n');

      for (const e of filtered) {
        const path = e.localPath ?? 'not cloned';
        const remote = e.remote ?? '-';
        process.stdout.write(`${e.namespace.padEnd(maxNs)}  ${path.padEnd(maxPath)}  ${remote.padEnd(10)}  ${e.access}\n`);
      }
    });

  // ── namespaces delete ───────────────────────────────────────────────────────

  namespacesCmd
    .command('delete <namespace>')
    .description('Delete all nodes and edges for a namespace from cloud and local cache')
    .option('--json', 'Output as JSON')
    .action(async (namespace: string, opts: { json?: boolean }) => {
      const fmt = new OutputFormatter((opts.json ?? false) || (program.opts().json ?? false));

      if (!isValidNamespace(namespace)) {
        fmt.error('VALIDATION_ERROR', namespaceError(namespace));
        return;
      }

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const result = await store.deleteNamespace(namespace);
      if (!result.data) {
        fmt.error(result.error?.code ?? 'UNKNOWN', result.error?.message ?? 'Delete failed');
        return;
      }

      fmt.success({
        namespace,
        deleted_nodes: result.data.deletedNodes,
        deleted_edges: result.data.deletedEdges,
      });
    });
}
