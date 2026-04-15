import { Command } from 'commander';
import { requireAuth } from '../auth/token.js';
import { getStore, createFormatter } from '../index.js';
import { program } from '../index.js';

export function registerSearchCommand(prog: Command): void {
  prog
    .command('search <query>')
    .description('Search nodes across all namespaces by keyword (title and body)')
    .option('--limit <n>', 'Maximum number of results to return', '30')
    .option('--namespace <ns>', 'Filter results to a specific namespace')
    .option('--remote', 'Query remote store directly')
    .option('--json', 'Output as JSON')
    .option('--llm', 'Compact output for LLM context')
    .action(async (query: string, opts: { limit: string; namespace?: string; remote?: boolean; json?: boolean; llm?: boolean }) => {
      const fmt = createFormatter(opts);
      requireAuth();

      const limit = Math.max(1, Math.min(100, parseInt(opts.limit, 10) || 30));

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }
      if (opts.remote && !store.isOnline) {
        fmt.error('OFFLINE', 'Remote store is not reachable');
        return;
      }

      const result = await store.searchNodes(query, limit);
      if (result.error) {
        fmt.error(result.error.code, result.error.message);
        return;
      }

      let nodes = result.data ?? [];
      if (opts.namespace) {
        nodes = nodes.filter((n) => n.namespace === opts.namespace);
      }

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
