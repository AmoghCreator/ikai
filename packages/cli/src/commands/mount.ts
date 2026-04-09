import { Command } from 'commander';
import { OutputFormatter } from '../output/formatter.js';
import { requireAuth } from '../auth/token.js';
import { loadContextFile } from '../auth/context-file.js';
import { getStore } from '../index.js';
import { program } from '../index.js';

export function registerMountCommand(prog: Command): void {
  prog
    .command('mount')
    .description('Pull namespaces from .ikai-context.yaml into local DuckDB projection')
    .option('--context <yaml-path>', 'Path to .ikai-context.yaml')
    .option('--json', 'Output as JSON')
    .action(async (opts: { context?: string; json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      requireAuth();

      const context = loadContextFile(opts.context);
      if (!context) {
        fmt.error('CONTEXT_FILE_NOT_FOUND', 'No .ikai-context.yaml found in current directory or parents');
        return;
      }

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const mounted: Array<{ namespace: string; nodes_pulled: number; readonly: boolean }> = [];

      for (const namespace of context.mount_namespaces) {
        const isReadonly = context.readonly_namespaces.includes(namespace);
        const result = await store.listNodesByNamespace(namespace);
        mounted.push({
          namespace,
          nodes_pulled: result.data?.length ?? 0,
          readonly: isReadonly,
        });
      }

      fmt.success({ mounted });
    });
}
