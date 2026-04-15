import { Command } from 'commander';
import { shortId } from '../output/formatter.js';
import { requireAuth } from '../auth/token.js';
import { getStore, createFormatter } from '../index.js';
import { program } from '../index.js';

export function registerResolveCommand(prog: Command): void {
  prog
    .command('resolve <title>')
    .description(
      'Resolve a node title (or partial title) to its ID. ' +
      'Returns matching nodes with short IDs. Use when you have a title but need the node ID for other commands.',
    )
    .option('--namespace <ns>', 'Restrict to a specific namespace')
    .option('--exact', 'Require exact title match (case-insensitive)')
    .option('--limit <n>', 'Maximum results', '5')
    .option('--json', 'Output as JSON')
    .option('--llm', 'Output compact format for LLM context')
    .action(async (title: string, opts: {
      namespace?: string;
      exact?: boolean;
      limit: string;
      json?: boolean;
      llm?: boolean;
    }) => {
      const fmt = createFormatter(opts);
      requireAuth();

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const limit = Math.max(1, Math.min(20, parseInt(opts.limit, 10) || 5));

      let results: { id: string; short_id: string; title: string; type: string; namespace: string }[];

      if (opts.namespace) {
        const found = await store.findNodesByTitle(opts.namespace, title);
        let nodes = found.data ?? [];
        if (opts.exact) {
          nodes = nodes.filter((n) => n.title.toLowerCase() === title.toLowerCase());
        }
        results = nodes.slice(0, limit).map((n) => ({
          id: n.id,
          short_id: shortId(n.id),
          title: n.title,
          type: n.type,
          namespace: n.namespace,
        }));
      } else {
        // Search across all namespaces
        const found = await store.searchNodes(title, limit * 3);
        let nodes = found.data ?? [];
        if (opts.exact) {
          nodes = nodes.filter((n) => n.title.toLowerCase() === title.toLowerCase());
        } else {
          // Rank by title relevance — exact title matches first, then contains
          const lower = title.toLowerCase();
          nodes.sort((a, b) => {
            const aExact = a.title.toLowerCase() === lower ? 0 : 1;
            const bExact = b.title.toLowerCase() === lower ? 0 : 1;
            if (aExact !== bExact) return aExact - bExact;
            const aContains = a.title.toLowerCase().includes(lower) ? 0 : 1;
            const bContains = b.title.toLowerCase().includes(lower) ? 0 : 1;
            return aContains - bContains;
          });
        }
        results = nodes.slice(0, limit).map((n) => ({
          id: n.id,
          short_id: shortId(n.id),
          title: n.title,
          type: n.type,
          namespace: n.namespace,
        }));
      }

      if (results.length === 0) {
        fmt.error('NODE_NOT_FOUND', `No nodes matching title "${title}"`);
        return;
      }

      fmt.success({ query: title, count: results.length, matches: results });
    });
}
