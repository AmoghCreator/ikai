import { Command } from 'commander';
import { writeFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { OutputFormatter } from '../output/formatter.js';
import { requireAuth } from '../auth/token.js';
import { loadContextFile } from '../auth/context-file.js';
import { getStore } from '../index.js';
import { program } from '../index.js';

const CONTEXT_FILENAME = '.ikai-context.yaml';

function writeContextFile(namespace: string): void {
  const path = resolve(process.cwd(), CONTEXT_FILENAME);
  const content = `mount_namespaces:\n  - ${namespace}\nreadonly_namespaces: []\n`;
  writeFileSync(path, content, 'utf-8');
}

export function registerMountCommand(prog: Command): void {
  prog
    .command('mount')
    .description('[DEPRECATED] Use `ikai init` (new namespace) or `ikai clone` (existing remote namespace)')
    .option('--context <yaml-path>', 'Path to .ikai-context.yaml')
    .option('--namespace <ns>', 'Mount a single namespace directly (bypasses context file)')
    .option('--json', 'Output as JSON')
    .action(async (opts: { context?: string; namespace?: string; json?: boolean }) => {
      process.stderr.write('Warning: `ikai mount` is deprecated. Use `ikai init` (new namespace) or `ikai clone` (existing remote namespace).\n\n');
      const fmt = new OutputFormatter(opts.json ?? false);
      requireAuth();

      let namespacesToMount: string[];
      let readonlySet: Set<string> = new Set();

      if (opts.namespace) {
        namespacesToMount = [opts.namespace];
        // Create .ikai-context.yaml in cwd if it doesn't exist yet
        const contextPath = resolve(process.cwd(), CONTEXT_FILENAME);
        if (!existsSync(contextPath)) {
          writeContextFile(opts.namespace);
          process.stderr.write(`Created ${CONTEXT_FILENAME} in ${process.cwd()}\n`);
        }
      } else {
        const context = loadContextFile(opts.context);
        if (!context) {
          fmt.error('CONTEXT_FILE_NOT_FOUND', 'No .ikai-context.yaml found in current directory or parents. Use --namespace <ns> to mount a namespace directly.');
          return;
        }
        namespacesToMount = context.mount_namespaces;
        readonlySet = new Set(context.readonly_namespaces);
      }

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const mounted: Array<{ namespace: string; nodes_pulled: number; readonly: boolean }> = [];

      for (const namespace of namespacesToMount) {
        const result = await store.listNodesByNamespace(namespace);
        mounted.push({
          namespace,
          nodes_pulled: result.data?.length ?? 0,
          readonly: readonlySet.has(namespace),
        });
      }

      fmt.success({ mounted });
    });
}
