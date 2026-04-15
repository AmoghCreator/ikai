import { Command } from 'commander';
import { listNamespaces, unregisterNamespace, findNamespace } from '../local/namespace-registry.js';
import { getDefaultRemote } from '../local/remote-config.js';
import { loadAuth } from '../auth/token.js';
import { CloudStore } from '../store/cloud.js';
import { existsSync, rmSync } from 'fs';
import { join } from 'path';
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
    .description('Remove a namespace from the local registry (and cloud store if online)')
    .option('--json', 'Output as JSON')
    .action(async (namespace: string, opts: { json?: boolean }) => {
      const fmt = new OutputFormatter((opts.json ?? false) || (program.opts().json ?? false));

      if (!isValidNamespace(namespace)) {
        fmt.error('VALIDATION_ERROR', namespaceError(namespace));
        return;
      }

      // Local-first: remove from the registry. Works without cloud.
      const entry = findNamespace(namespace);
      let localPath: string | null = entry?.path ?? null;
      unregisterNamespace(namespace);

      // Also remove the local .ikai/ directory if the path exists and the user wants it gone.
      // We only remove the graph artefacts (.ikai/ and nodes/), not the whole project directory.
      let removedLocal = false;
      if (localPath && existsSync(localPath)) {
        const ikaiDir = join(localPath, '.ikai');
        const nodesDir = join(localPath, 'nodes');
        if (existsSync(ikaiDir)) { rmSync(ikaiDir, { recursive: true, force: true }); removedLocal = true; }
        if (existsSync(nodesDir)) { rmSync(nodesDir, { recursive: true, force: true }); }
      }

      // Best-effort cloud delete — silently skip if offline.
      let cloudResult: { deletedNodes: number; deletedEdges: number } | null = null;
      const store = getStore(program);
      if (store?.isOnline) {
        const result = await store.deleteNamespace(namespace);
        if (result.data) cloudResult = { deletedNodes: result.data.deletedNodes, deletedEdges: result.data.deletedEdges };
      }

      fmt.success({
        namespace,
        registry_removed: true,
        local_artefacts_removed: removedLocal,
        local_path: localPath,
        cloud_deleted_nodes: cloudResult?.deletedNodes ?? null,
        cloud_deleted_edges: cloudResult?.deletedEdges ?? null,
      });
    });
}
