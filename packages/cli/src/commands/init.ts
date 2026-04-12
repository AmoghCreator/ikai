import { Command } from 'commander';
import { mkdirSync, existsSync } from 'fs';
import { join, resolve, basename } from 'path';
import { OutputFormatter } from '../output/formatter.js';
import { loadAuth } from '../auth/token.js';
import {
  writeNamespaceConfig,
  readNamespaceConfig,
  isNamespaceDir,
} from '../local/namespace-config.js';
import { writeGraphIndex, emptyIndex } from '../local/graph-index.js';
import { registerNamespace } from '../local/namespace-registry.js';
import { readRemotesConfig } from '../local/remote-config.js';
import type { NamespaceConfig } from '../schema/types.js';

export function registerInitCommand(prog: Command): void {
  prog
    .command('init [name]')
    .description('Initialize a new namespace directory')
    .option('--json', 'Output as JSON')
    .action(async (name: string | undefined, opts: { json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);

      // Determine target directory
      let targetDir: string;
      let nsName: string;

      if (!name || name === '.') {
        // Init in current directory
        targetDir = resolve(process.cwd());
        nsName = basename(targetDir);
      } else {
        targetDir = resolve(process.cwd(), name);
        nsName = name;
      }

      // Check if already initialized — re-register in case registry was wiped
      if (isNamespaceDir(targetDir)) {
        const existingConfig = readNamespaceConfig(targetDir);
        if (existingConfig) {
          registerNamespace(existingConfig.namespace, targetDir, existingConfig.remote);
          fmt.success({ namespace: existingConfig.namespace, path: targetDir, remote: existingConfig.remote, note: 'Already initialized; re-registered in namespace registry.' });
        } else {
          fmt.error('VALIDATION_ERROR', `This directory is already an ikai namespace.`);
        }
        return;
      }

      // If creating a new directory, check it doesn't exist
      if (name && name !== '.' && existsSync(targetDir)) {
        fmt.error('VALIDATION_ERROR', `Directory '${name}' already exists. Use \`ikai init .\` from inside it, or choose a different name.`);
        return;
      }

      // Auto-detect username from auth
      const auth = loadAuth();
      const owner = auth?.username ?? 'local';
      const namespace = `@${owner}/${nsName}`;

      // Check for existing remotes
      const remotesConfig = readRemotesConfig();
      const selectedRemote = remotesConfig.default ?? null;

      // Create directory structure
      const ikaiDir = join(targetDir, '.ikai');
      const sourcesDir = join(ikaiDir, 'sources');
      const nodesDir = join(targetDir, 'nodes');

      mkdirSync(sourcesDir, { recursive: true });
      mkdirSync(nodesDir, { recursive: true });

      // Write config.yaml
      const config: NamespaceConfig = {
        namespace,
        remote: selectedRemote,
        source_of_truth: 'local',
        created_at: new Date().toISOString(),
        last_synced_at: null,
      };
      writeNamespaceConfig(targetDir, config);

      // Write empty graph.json
      writeGraphIndex(ikaiDir, emptyIndex(namespace));

      // Register in global namespace registry
      registerNamespace(namespace, targetDir, selectedRemote);

      fmt.success({
        namespace,
        path: targetDir,
        remote: selectedRemote,
      });
    });
}
