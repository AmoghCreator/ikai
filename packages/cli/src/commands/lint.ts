import { Command } from 'commander';
import { requireAuth } from '../auth/token.js';
import { buildAdjacencyList } from '../graph/adjacency.js';
import { detectCycles } from '../graph/cycles.js';
import { detectOrphans } from '../lint/orphans.js';
import { detectStaleNodes } from '../lint/stale.js';
import { detectMissingBacklinks } from '../lint/backlinks.js';
import { getStore, createFormatter } from '../index.js';
import { program } from '../index.js';
import { findNamespaceRoot, readNamespaceConfig } from '../local/namespace-config.js';
import { readGraphIndex, writeGraphIndex, rebuildGraphIndex } from '../local/graph-index.js';
import { join } from 'path';

export function registerLintCommand(prog: Command): void {
  prog
    .command('lint')
    .description('Health-check the knowledge graph')
    .option('--namespace <ns>', 'Namespace to lint')
    .option('--sync', 'Sync .md file edits into graph.json before linting')
    .option('--suggest', 'Include suggested questions in output')
    .option('--show-proposals', 'Include open proposal nodes in output')
    .option('--json', 'Output as JSON')
    .option('--llm', 'Compact output for LLM context')
    .action(async (opts: {
      namespace?: string;
      sync?: boolean;
      suggest?: boolean;
      showProposals?: boolean;
      json?: boolean;
      llm?: boolean;
    }) => {
      const fmt = createFormatter(opts);

      // --sync: rebuild graph.json from .md files before linting
      if (opts.sync) {
        const nsRoot = findNamespaceRoot();
        if (!nsRoot) {
          fmt.error('NOT_IN_NAMESPACE', 'Not inside an ikai namespace. Run `ikai init` first.');
          return;
        }

        const config = readNamespaceConfig(nsRoot);
        const ikaiDir = join(nsRoot, '.ikai');
        const oldIndex = readGraphIndex(ikaiDir);
        const newIndex = rebuildGraphIndex(nsRoot, config.namespace);

        // Compare and report changes
        const oldNodeIds = new Set(oldIndex.nodes.map((n) => n.id));
        const newNodeIds = new Set(newIndex.nodes.map((n) => n.id));
        const oldEdgeIds = new Set(oldIndex.edges.map((e) => e.id));
        const newEdgeIds = new Set(newIndex.edges.map((e) => e.id));

        const syncChanges: Array<Record<string, unknown>> = [];

        for (const node of newIndex.nodes) {
          const old = oldIndex.nodes.find((n) => n.id === node.id);
          if (!old) {
            syncChanges.push({ type: 'node_added', id: node.id, title: node.title });
          } else if (old.content_hash !== node.content_hash) {
            const changes: string[] = [];
            if (old.title !== node.title) changes.push('title');
            if (old.body !== node.body) changes.push('body');
            syncChanges.push({ type: 'node_modified', id: node.id, title: node.title, changes });
          }
        }

        for (const old of oldIndex.nodes) {
          if (!newNodeIds.has(old.id)) {
            syncChanges.push({ type: 'node_deleted', id: old.id, title: old.title });
          }
        }

        for (const edge of newIndex.edges) {
          if (!oldEdgeIds.has(edge.id)) {
            syncChanges.push({ type: 'edge_added', id: edge.id, from: edge.from, to: edge.to, edgeType: edge.type });
          }
        }

        for (const edge of oldIndex.edges) {
          if (!newEdgeIds.has(edge.id)) {
            syncChanges.push({ type: 'edge_removed', id: edge.id, from: edge.from, to: edge.to, edgeType: edge.type });
          }
        }

        writeGraphIndex(ikaiDir, newIndex);

        if (!opts.json && syncChanges.length > 0) {
          process.stdout.write(`Synced ${syncChanges.length} changes from .md files:\n`);
          for (const c of syncChanges) {
            process.stdout.write(`  ${String(c['type'])}: ${String(c['title'] ?? c['id'])}\n`);
          }
          process.stdout.write('\n');
        }

        // Now run lint against the local index data
        const nodes = newIndex.nodes.map((n) => ({
          id: n.id,
          namespace: config.namespace,
          type: n.type,
          title: n.title,
          body: n.body,
          sources: n.sources,
          authority: n.authority,
          last_confirmed_at: n.last_confirmed_at,
          created_at: n.created_at,
          updated_at: n.updated_at,
        }));

        const edges = newIndex.edges.map((e) => ({
          id: e.id,
          from_node: e.from,
          to_node: e.to,
          type: e.type as import('../schema/types.js').EdgeType,
          weight: e.weight,
          authored_by: 'human',
          namespace: config.namespace,
          created_at: new Date().toISOString(),
        }));

        const adj = buildAdjacencyList(nodes, edges);
        const orphans = detectOrphans(adj);
        const cycles = detectCycles(adj);
        const stale = detectStaleNodes(nodes);
        const missingBacklinks = detectMissingBacklinks(edges);

        const contradictions = edges
          .filter((e) => e.type === 'contradicts')
          .map((e) => ({ type: 'contradiction' as const, edge_id: e.id, from: e.from_node, to: e.to_node }));

        const issues: Array<Record<string, unknown>> = [
          ...orphans.map((o) => ({ type: 'orphan', node_id: o.node_id, title: o.title, suggestion: o.suggestion })),
          ...stale.map((s) => ({ type: 'stale', node_id: s.node_id, days_since_update: s.days_since_update })),
          ...cycles.map((c) => ({ type: 'cycle', nodes: c, severity: 'critical' })),
          ...contradictions,
          ...missingBacklinks.map((m) => ({ type: 'missing_backlink', from: m.from, to: m.to, suggested_type: m.suggested_type })),
        ];

        const summary = {
          orphans: orphans.length,
          stale: stale.length,
          cycles: cycles.length,
          contradictions: contradictions.length,
          missing_backlinks: missingBacklinks.length,
          sync_changes: syncChanges.length,
        };

        const result: Record<string, unknown> = { issues, summary };
        if (syncChanges.length > 0) result['sync_changes'] = syncChanges;
        fmt.success(result);
        return;
      }

      // Original lint path: requires auth and cloud store
      const auth = requireAuth();

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const namespace = opts.namespace ?? auth.namespace_root + '/default';

      const [nodesResult, edgesResult] = await Promise.all([
        store.listNodesByNamespace(namespace),
        store.listEdgesByNamespace(namespace),
      ]);

      const nodes = nodesResult.data ?? [];
      const edges = edgesResult.data ?? [];
      const adj = buildAdjacencyList(nodes, edges);

      // Run all lint checks
      const orphans = detectOrphans(adj);
      const cycles = detectCycles(adj);
      const stale = detectStaleNodes(nodes);
      const missingBacklinks = detectMissingBacklinks(edges);

      // Contradictions: find edges of type 'contradicts'
      const contradictions = edges
        .filter((e) => e.type === 'contradicts')
        .map((e) => ({ type: 'contradiction' as const, edge_id: e.id, from: e.from_node, to: e.to_node }));

      // Build issues array per contract
      const issues: Array<Record<string, unknown>> = [
        ...orphans.map((o) => ({ type: 'orphan', node_id: o.node_id, title: o.title, suggestion: o.suggestion })),
        ...stale.map((s) => ({ type: 'stale', node_id: s.node_id, days_since_update: s.days_since_update })),
        ...cycles.map((c) => ({ type: 'cycle', nodes: c, severity: 'critical' })),
        ...contradictions,
        ...missingBacklinks.map((m) => ({ type: 'missing_backlink', from: m.from, to: m.to, suggested_type: m.suggested_type })),
      ];

      const summary = {
        orphans: orphans.length,
        stale: stale.length,
        cycles: cycles.length,
        contradictions: contradictions.length,
        missing_backlinks: missingBacklinks.length,
      };

      const result: Record<string, unknown> = { issues, summary };

      if (opts.suggest) {
        // Suggest questions for stale nodes
        result['suggested_questions'] = stale.slice(0, 5).map((s) => {
          const node = nodes.find((n) => n.id === s.node_id);
          return node ? `Is "${node.title}" still accurate? Last confirmed ${s.days_since_update} days ago.` : '';
        }).filter(Boolean);
      }

      if (opts.showProposals) {
        const proposalNodes = nodes.filter((n) =>
          n.title.startsWith('Proposal:') && n.body?.includes('Status**: OPEN'),
        );
        result['open_proposals'] = proposalNodes.map((n) => ({ id: n.id, title: n.title, namespace: n.namespace }));
      }

      fmt.success(result);
    });
}
