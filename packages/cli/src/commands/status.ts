import { Command } from 'commander';
import { join } from 'path';
import { OutputFormatter } from '../output/formatter.js';
import { findNamespaceRoot, readNamespaceConfig } from '../local/index.js';
import { computeLocalDiff } from '../sync/diff-engine.js';

export function registerStatusCommand(prog: Command): void {
  prog
    .command('status')
    .description('Show local changes relative to graph.json')
    .option('--json', 'Output as JSON')
    .action(async (opts: { json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);

      const nsRoot = findNamespaceRoot();
      if (!nsRoot) {
        fmt.error('CONTEXT_FILE_NOT_FOUND', 'Not inside an ikai namespace. Run `ikai init` first.');
        return;
      }

      const config = readNamespaceConfig(nsRoot);
      const diff = computeLocalDiff(nsRoot);

      if (opts.json) {
        fmt.success({
          namespace: config.namespace,
          remote: config.remote,
          last_synced_at: config.last_synced_at,
          modified: diff.modified.map((e) => ({ file: e.file, changes: e.changes })),
          new: diff.new_nodes.map((e) => ({ file: e.file })),
          deleted: diff.deleted.map((e) => ({ file: e.file, id: e.id })),
          errors: diff.errors.map((e) => ({ file: e.file, message: e.error })),
          unchanged: diff.unchanged,
        });
        return;
      }

      // Human-readable output
      const lines: string[] = [];
      lines.push(`Namespace: ${config.namespace}`);
      if (config.remote) {
        lines.push(`Remote: ${config.remote} (last synced: ${config.last_synced_at ?? 'never'})`);
      }
      lines.push('');

      for (const entry of diff.modified) {
        lines.push(`Modified:  ${entry.file} (${entry.changes.join(', ')})`);
      }
      for (const entry of diff.new_nodes) {
        lines.push(`New:       ${entry.file}`);
      }
      for (const entry of diff.deleted) {
        lines.push(`Deleted:   ${entry.file}`);
      }
      for (const entry of diff.errors) {
        lines.push(`Error:     ${entry.file} (${entry.error})`);
      }
      if (diff.modified.length === 0 && diff.new_nodes.length === 0 && diff.deleted.length === 0 && diff.errors.length === 0) {
        lines.push('No changes detected.');
      }
      lines.push(`Unchanged: ${diff.unchanged} nodes`);

      process.stdout.write(lines.join('\n') + '\n');
    });
}
