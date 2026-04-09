import { Command } from 'commander';
import { readFileSync } from 'fs';
import { OutputFormatter } from '../output/formatter.js';
import { requireAuth } from '../auth/token.js';
import { checkAuthority, isWriteAllowed } from '../auth/authority.js';
import { isValidNamespace } from '../schema/validation.js';
import { storeRawSource } from '../ingest/source-store.js';
import { findDedupCandidates } from '../ingest/dedup.js';
import { computeNodeDiff } from '../graph/diff.js';
import { renderWikiPage } from '../render/wiki.js';
import { appendLogEntry } from '../render/log.js';
import { getStore } from '../index.js';
import { program } from '../index.js';
import type { NodeType, EdgeType } from '../schema/types.js';

interface ExtractionSchema {
  source_path: string;
  proposed_nodes: Array<{
    title: string;
    type: NodeType;
    body: string;
    confidence: number;
  }>;
  proposed_edges: Array<{
    from_title: string;
    to_title: string;
    type: EdgeType;
    weight: number;
  }>;
}

export function registerIngestCommand(prog: Command): void {
  prog
    .command('ingest <source-path>')
    .description('Ingest a raw source document into the knowledge graph')
    .requiredOption('--namespace <ns>', 'Target namespace (e.g. @alice/research)')
    .requiredOption('--extracted <json-path>', 'Path to LLM extraction JSON, or - for stdin')
    .option('--json', 'Output as JSON')
    .action(async (sourcePath: string, opts: {
      namespace: string;
      extracted: string;
      json?: boolean;
    }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      const auth = requireAuth();

      if (!isValidNamespace(opts.namespace)) {
        fmt.error('VALIDATION_ERROR', `Invalid namespace format: ${opts.namespace}`);
        return;
      }

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      if (!store.isOnline) {
        fmt.error('OFFLINE', 'Cloud store is unreachable. Ingest requires cloud connectivity.');
        return;
      }

      const tier = await checkAuthority(store, auth.username, opts.namespace);
      if (!isWriteAllowed(tier)) {
        fmt.error('NAMESPACE_DENIED', `No write access to namespace ${opts.namespace}`);
        return;
      }

      // Parse extraction JSON
      let extraction: ExtractionSchema;
      try {
        const raw = opts.extracted === '-'
          ? readFileSync('/dev/stdin', 'utf-8')
          : readFileSync(opts.extracted, 'utf-8');
        extraction = JSON.parse(raw) as ExtractionSchema;
      } catch (err) {
        fmt.error('VALIDATION_ERROR', `Failed to parse extraction JSON: ${String(err)}`);
        return;
      }

      // Store raw source with dedup check
      let sourceId: string;
      try {
        const sourceResult = await storeRawSource(store, sourcePath, opts.namespace, auth.username);
        sourceId = sourceResult.source.id;
      } catch (err) {
        fmt.error('UNKNOWN', `Failed to store raw source: ${String(err)}`);
        return;
      }

      // Load existing nodes for diff/dedup
      const existingResult = await store.listNodesByNamespace(opts.namespace);
      const existingNodes = existingResult.data ?? [];
      const existingByTitle = new Map(
        existingNodes.map((n) => [n.title.toLowerCase().trim(), n]),
      );

      // Graph diff
      const diff = computeNodeDiff(extraction.proposed_nodes, existingNodes, existingByTitle);

      const now = new Date().toISOString();
      let nodesCreated = 0;
      let nodesUpdated = 0;
      const dedupCandidates: Array<{ existing_id: string; existing_title: string; action: string }> = [];
      const titleToId = new Map<string, string>(existingNodes.map((n) => [n.title, n.id]));

      // Create new nodes
      for (const proposed of diff.toCreate) {
        const result = await store.createNode({
          namespace: opts.namespace,
          type: proposed.type,
          title: proposed.title,
          body: proposed.body ?? null,
          sources: [sourceId],
          confidence: proposed.confidence,
          authority: auth.username,
          last_confirmed_at: now,
        });
        if (result.data) {
          titleToId.set(proposed.title, result.data.id);
          nodesCreated++;
          await renderWikiPage(result.data, opts.namespace);
        }
      }

      // Update existing nodes
      for (const toUpdate of diff.toUpdate) {
        const result = await store.updateNode(toUpdate.existingId, {
          body: toUpdate.body ?? null,
          confidence: toUpdate.confidence,
        });
        if (result.data) {
          titleToId.set(toUpdate.title, toUpdate.existingId);
          nodesUpdated++;
          await renderWikiPage(result.data, opts.namespace);
        }
        dedupCandidates.push({
          existing_id: toUpdate.existingId,
          existing_title: toUpdate.title,
          action: 'merged',
        });
      }

      // Skip dedup candidates
      for (const skip of diff.toSkip) {
        dedupCandidates.push({
          existing_id: skip.existingId,
          existing_title: skip.title,
          action: 'created_new',
        });
      }

      // Create edges
      let edgesCreated = 0;
      for (const proposed of extraction.proposed_edges) {
        const fromId = titleToId.get(proposed.from_title);
        const toId = titleToId.get(proposed.to_title);
        if (!fromId || !toId || fromId === toId) continue;

        const result = await store.createEdge({
          from_node: fromId,
          to_node: toId,
          type: proposed.type,
          weight: proposed.weight,
          authored_by: auth.username,
          namespace: opts.namespace,
        });
        if (result.data) {
          edgesCreated++;
          // Update last_confirmed_at if confirms target node
          if (proposed.type === 'supports' || proposed.type === 'derived_from') {
            await store.updateNode(toId, { last_confirmed_at: now });
          }
        }
      }

      const wikiPagesRendered = nodesCreated + nodesUpdated;

      // Append to operation log
      await store.appendLog({
        operation: 'ingest',
        namespace: opts.namespace,
        target_id: sourceId,
        actor: auth.username,
        payload: { source_path: sourcePath, nodes_created: nodesCreated, edges_created: edgesCreated },
      });

      // Also write human log.md
      await appendLogEntry({
        operation: 'ingest',
        actor: auth.username,
        namespace: opts.namespace,
        targetIds: [sourceId],
        timestamp: now,
      });

      fmt.success({
        source_id: sourceId,
        nodes_created: nodesCreated,
        nodes_updated: nodesUpdated,
        edges_created: edgesCreated,
        wiki_pages_rendered: wikiPagesRendered,
        dedup_candidates: dedupCandidates,
      });
    });
}
