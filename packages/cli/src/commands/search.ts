import { Command } from 'commander';
import { OutputFormatter } from '../output/formatter.js';
import { requireAuth } from '../auth/token.js';
import { getStore } from '../index.js';
import { program } from '../index.js';

export function registerSearchCommand(prog: Command): void {
  prog
    .command('search <query>')
    .description('Search nodes across all namespaces by keyword (title and body)')
    .option('--limit <n>', 'Maximum number of results to return', '30')
    .option('--json', 'Output as JSON')
    .action(async (query: string, opts: { limit: string; json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      requireAuth();

      const limit = Math.max(1, Math.min(100, parseInt(opts.limit, 10) || 30));

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const result = await store.searchNodes(query, limit);
      if (result.error) {
        fmt.error(result.error.code, result.error.message);
        return;
      }

      const nodes = result.data ?? [];

      if (opts.json) {
        fmt.success({ query, count: nodes.length, nodes });
        return;
      }

      if (nodes.length === 0) {
        process.stdout.write(`No nodes found matching "${query}".\n`);
        return;
      }

      process.stdout.write(`Found ${nodes.length} node(s) matching "${query}":\n\n`);
      for (const node of nodes) {
        const snippet = node.body
          ? node.body.slice(0, 120).replace(/\n/g, ' ') + (node.body.length > 120 ? '…' : '')
          : '(no body)';
        process.stdout.write(`  [${node.id}] ${node.title} (@${node.namespace}) [${node.type}]\n    ${snippet}\n\n`);
      }
    });
}
