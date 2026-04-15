import { Command } from 'commander';
import { createFormatter, getStore, program } from '../index.js';
import { requireAuth } from '../auth/token.js';
import { isValidNamespace, namespaceError } from '../schema/validation.js';

export function registerSourcesCommand(prog: Command): void {
  prog
    .command('sources')
    .description('List ingested source documents in a namespace')
    .requiredOption('--namespace <ns>', 'Namespace to list sources for')
    .option('--json', 'Output as JSON')
    .option('--llm', 'Compact output for LLM context')
    .action(async (opts: { namespace: string; json?: boolean; llm?: boolean }) => {
      const fmt = createFormatter(opts);
      requireAuth();

      if (!isValidNamespace(opts.namespace)) {
        fmt.error('VALIDATION_ERROR', namespaceError(opts.namespace));
        return;
      }

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const nodesResult = await store.listNodesByNamespace(opts.namespace);
      const nodes = nodesResult.data ?? [];

      // Collect distinct source paths and count nodes per source
      const sourceMap = new Map<string, { node_count: number; node_types: Map<string, number> }>();
      for (const node of nodes) {
        for (const src of node.sources) {
          if (!sourceMap.has(src)) {
            sourceMap.set(src, { node_count: 0, node_types: new Map() });
          }
          const entry = sourceMap.get(src)!;
          entry.node_count++;
          entry.node_types.set(node.type, (entry.node_types.get(node.type) ?? 0) + 1);
        }
      }

      const sources = [...sourceMap.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([path, info]) => ({
          source: path,
          node_count: info.node_count,
          node_types: Object.fromEntries(info.node_types),
        }));

      const noSourceCount = nodes.filter((n) => n.sources.length === 0).length;

      fmt.success({
        namespace: opts.namespace,
        total_sources: sources.length,
        total_nodes: nodes.length,
        nodes_without_source: noSourceCount,
        sources,
      });
    });
}
