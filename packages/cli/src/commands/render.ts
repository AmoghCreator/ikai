import { Command } from 'commander';
import { join } from 'path';
import { mkdirSync } from 'fs';
import { OutputFormatter } from '../output/formatter.js';
import { requireAuth, loadAuth } from '../auth/token.js';
import { resolveIdentity } from '../auth/identity.js';
import { renderWikiPage } from '../render/wiki.js';
import { regenerateIndex } from '../render/index.js';
import { appendLogEntry } from '../render/log.js';
import { getStore } from '../index.js';
import { program } from '../index.js';
import type { Node, Edge } from '../schema/types.js';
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

      // Try local-first: rebuild graph.json from nodes/*.md, then render wiki pages
      const nsRoot = findNamespaceRoot();
      if (nsRoot && (opts.all || !nodeId)) {
        const config = readNamespaceConfig(nsRoot);
        const namespace = opts.namespace ?? config.namespace;
        const ikaiDir = join(nsRoot, '.ikai');
        const wikiDir = join(nsRoot, 'wiki');
        mkdirSync(wikiDir, { recursive: true });

        // Rebuild graph.json from .md files
        const index = rebuildGraphIndex(nsRoot, namespace);
        writeGraphIndex(ikaiDir, index);

        // Build edge lookup for wiki page rendering
        const allEdges: Edge[] = index.edges.map((e) => ({
          id: e.id,
          from_node: e.from,
          to_node: e.to,
          type: e.type as Edge['type'],
          weight: e.weight,
          authored_by: 'local',
          namespace,
          created_at: new Date(0).toISOString(),
        }));

        // Build title lookup for resolving UUIDs to names in wiki links
        const idToTitle = new Map<string, string>(index.nodes.map((n) => [n.id, n.title]));

        // Render wiki page for every node
        const nodes: Node[] = index.nodes.map((n) => ({
          id: n.id,
          namespace,
          type: n.type,
          title: n.title,
          body: n.body,
          sources: n.sources,
          authority: n.authority,
          last_confirmed_at: n.last_confirmed_at,
          created_at: n.created_at,
          updated_at: n.updated_at,
        }));

        let rendered = 0;
        for (const node of nodes) {
          const nodeEdges = allEdges.filter(
            (e) => e.from_node === node.id || e.to_node === node.id,
          );
          await renderWikiPage(node, namespace, nodeEdges, idToTitle, wikiDir);
          rendered++;
        }

        // Regenerate wiki/index.md
        const byNs = new Map([[namespace, nodes]]);
        await regenerateIndex(byNs, wikiDir);

        // Append log entry
        const auth = loadAuth();
        await appendLogEntry({
          operation: 'render',
          actor: auth?.username ?? 'local',
          namespace,
          targetIds: nodes.map((n) => n.id),
          timestamp: new Date().toISOString(),
          detail: `rendered ${rendered} pages`,
        }, wikiDir);

        fmt.success({
          rendered_pages: rendered,
          namespace,
          wiki_dir: wikiDir,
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
