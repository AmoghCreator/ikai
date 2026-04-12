import { Command } from 'commander';
import { join } from 'path';
import { OutputFormatter } from '../output/formatter.js';
import { requireAuth, loadAuth } from '../auth/token.js';
import { renderWikiPage } from '../render/wiki.js';
import { regenerateIndex } from '../render/index.js';
import { getStore } from '../index.js';
import { program } from '../index.js';
import {
  findNamespaceRoot,
  readNamespaceConfig,
  readGraphIndex,
  rebuildGraphIndex,
  writeGraphIndex,
} from '../local/index.js';

export function registerRenderCommands(prog: Command): void {
  prog
    .command('render [node-id]')
    .description('Regenerate wiki pages from graph state')
    .option('--all', 'Render all nodes in the authenticated namespace')
    .option('--namespace <ns>', 'Namespace to render (used with --all)')
    .option('--json', 'Output as JSON')
    .action(async (nodeId: string | undefined, opts: {
      all?: boolean;
      namespace?: string;
      json?: boolean;
    }) => {
      const fmt = new OutputFormatter(opts.json ?? false);

      // Try local-first: rebuild graph.json from nodes/*.md
      const nsRoot = findNamespaceRoot();
      if (nsRoot && (opts.all || !nodeId)) {
        const config = readNamespaceConfig(nsRoot);
        const namespace = opts.namespace ?? config.namespace;
        const ikaiDir = join(nsRoot, '.ikai');

        // Rebuild graph.json from .md files
        const index = rebuildGraphIndex(nsRoot, namespace);
        writeGraphIndex(ikaiDir, index);

        fmt.success({
          rendered_pages: index.nodes.length,
          namespace,
          graph_json_rebuilt: true,
        });
        return;
      }

      // Fallback: cloud store
      const auth = requireAuth();
      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      if (opts.all) {
        if (!opts.namespace && !auth.namespace_root) {
          fmt.error('VALIDATION_ERROR', 'No active namespace. Pass --namespace <ns> or run ikai mount first.');
          return;
        }
        const namespace = opts.namespace ?? auth.namespace_root;
        const nodesResult = await store.listNodesByNamespace(namespace);
        if (!nodesResult.data) {
          fmt.error(nodesResult.error?.code ?? 'UNKNOWN', nodesResult.error?.message ?? 'No nodes');
          return;
        }

        let rendered = 0;
        for (const node of nodesResult.data) {
          const edges = await store.listEdgesFromNode(node.id);
          const edgesTo = await store.listEdgesToNode(node.id);
          const allEdges = [...(edges.data ?? []), ...(edgesTo.data ?? [])];
          await renderWikiPage(node, namespace, allEdges);
          rendered++;
        }

        const byNs = new Map([[namespace, nodesResult.data]]);
        await regenerateIndex(byNs);

        fmt.success({ rendered_pages: rendered, namespace });
        return;
      }

      if (!nodeId) {
        fmt.error('VALIDATION_ERROR', 'Specify a node ID or use --all');
        return;
      }

      const nodeResult = await store.getNode(nodeId);
      if (!nodeResult.data) {
        fmt.error('NODE_NOT_FOUND', `Node ${nodeId} not found`);
        return;
      }

      const edges = await store.listEdgesFromNode(nodeId);
      const edgesTo = await store.listEdgesToNode(nodeId);
      const allEdges = [...(edges.data ?? []), ...(edgesTo.data ?? [])];
      const path = await renderWikiPage(nodeResult.data, nodeResult.data.namespace, allEdges);

      fmt.success({ rendered: [{ node_id: nodeId, path }] });
    });
}
