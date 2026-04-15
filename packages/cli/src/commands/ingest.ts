import { Command } from 'commander';
import { readFileSync, existsSync, mkdirSync } from 'fs';
import { basename, join } from 'path';
import { randomUUID } from 'crypto';
import { OutputFormatter } from '../output/formatter.js';
import { requireAuth } from '../auth/token.js';
import { resolveIdentity } from '../auth/identity.js';
import { checkAuthority, isWriteAllowed } from '../auth/authority.js';
import { isValidNamespace, namespaceError } from '../schema/validation.js';
import { storeRawSource } from '../ingest/source-store.js';
import { computeTitleSimilarity } from '../ingest/dedup.js';
import { diagnoseExtraction } from '../ingest/diagnostics.js';
import { computeNodeDiff } from '../graph/diff.js';
import { renderWikiPage } from '../render/wiki.js';
import { appendLogEntry } from '../render/log.js';
import { getStore } from '../index.js';
import { program } from '../index.js';
import type { NodeType, EdgeType, NodeFile, EdgeRef } from '../schema/types.js';
import {
  findNamespaceRoot,
  readNamespaceConfig,
  readGraphIndex,
  writeGraphIndex,
  upsertNodeEntry,
  addEdgeEntry,
  deterministicEdgeId,
  writeNodeFile,
  resolveNodeFilename,
  computeContentHash,
  nodeRelativePath,
  readAllNodeFiles,
} from '../local/index.js';
import { copySourceToStore } from '../local/source-store.js';

interface ExtractionSchema {
  source_path: string;
  proposed_nodes: Array<{
    title: string;
    type: NodeType;
    body: string;
    section_index?: number;
    heading_level?: number;
    parent_section_title?: string;
  }>;
  proposed_edges: Array<{
    from_title: string;
    to_title?: string;
    to_id?: string;
    type: EdgeType;
    weight: number;
  }>;
}

export function registerIngestCommand(prog: Command): void {
  prog
    .command('ingest <source-path>')
    .description('Ingest a raw source document into the knowledge graph')
    .option('--namespace <ns>', 'Target namespace (defaults to local .ikai/config.yaml)')
    .requiredOption('--extracted <json-path>', 'Path to LLM extraction JSON, or - for stdin')
    .option('--json', 'Output as JSON')
    .action(async (sourcePath: string, opts: {
      namespace?: string;
      extracted: string;
      json?: boolean;
    }) => {
      const fmt = new OutputFormatter(opts.json ?? false);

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

      // Run advisory quality diagnostics — never blocks, always informational
      const diagnostics = diagnoseExtraction(extraction);
      for (const d of diagnostics) {
        fmt.warn(d.code, d.message);
      }

      // Try local-first
      const nsRoot = findNamespaceRoot();
      if (nsRoot) {
        const config = readNamespaceConfig(nsRoot);
        const namespace = opts.namespace ?? config.namespace;
        const identity = resolveIdentity();
        const authority = identity.username;
        const now = new Date().toISOString();
        const ikaiDir = join(nsRoot, '.ikai');
        const nodesDir = join(nsRoot, 'nodes');
        const index = readGraphIndex(ikaiDir);

        // Create source-based subdirectory for segregation
        const sourceSlug = basename(sourcePath).replace(/\.[^.]+$/, '')
          .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'untitled';
        const sourceNodesDir = join(nodesDir, sourceSlug);
        mkdirSync(sourceNodesDir, { recursive: true });

        // Copy raw source to .ikai/sources/
        let sourceStoragePath = '';
        if (existsSync(sourcePath)) {
          sourceStoragePath = copySourceToStore(sourcePath, ikaiDir);
        }

        // Load existing nodes for diff/dedup
        const existingNodes = readAllNodeFiles(nodesDir);
        const existingByTitle = new Map(
          existingNodes.map((n) => [n.title.toLowerCase().trim(), n]),
        );

        // Build Node-compatible objects for computeNodeDiff
        const existingAsNodes = existingNodes.map((n) => ({
          id: n.id, namespace: n.namespace, type: n.type, title: n.title,
          body: n.body, sources: n.sources, authority: n.authority,
          last_confirmed_at: n.last_confirmed_at, created_at: n.created_at,
          updated_at: n.updated_at,
        }));
        const existingByTitleForDiff = new Map(
          existingAsNodes.map((n) => [n.title.toLowerCase().trim(), n]),
        );

        const diff = computeNodeDiff(extraction.proposed_nodes, existingAsNodes, existingByTitleForDiff);

        let nodesCreated = 0;
        let nodesUpdated = 0;
        let edgesCreated = 0;
        const titleToId = new Map<string, string>(existingNodes.map((n) => [n.title, n.id]));
        // Track which node IDs were created or updated in THIS ingest session
        const sessionNodeIds = new Set<string>();

        // Create new nodes as .md files
        for (const proposed of diff.toCreate) {
          const id = randomUUID();
          const node: NodeFile = {
            id,
            type: proposed.type,
            namespace,
            authority,
            sources: sourceStoragePath ? [sourceStoragePath] : [],
            edges: [],
            last_confirmed_at: now,
            created_at: now,
            updated_at: now,
            title: proposed.title,
            body: `# ${proposed.title}\n\n${proposed.body ?? ''}`,
            filePath: '',
          };

          const filename = resolveNodeFilename(proposed.title, sourceNodesDir);
          const filePath = join(sourceNodesDir, filename);
          node.filePath = filePath;
          writeNodeFile(filePath, node);

          const hash = computeContentHash(filePath);
          upsertNodeEntry(index, {
            id,
            title: proposed.title,
            type: proposed.type,
            file: nodeRelativePath(filePath, nsRoot),
            body: node.body,
            content_hash: hash,
            sources: node.sources,
            authority,
            last_confirmed_at: now,
            created_at: now,
            updated_at: now,
          });

          titleToId.set(proposed.title, id);
          sessionNodeIds.add(id);
          nodesCreated++;
        }

        // Update existing nodes
        for (const toUpdate of diff.toUpdate) {
          const existingNode = existingNodes.find((n) => n.id === toUpdate.existingId);
          if (!existingNode) continue;
          existingNode.body = `# ${toUpdate.title}\n\n${toUpdate.body ?? ''}`;
          existingNode.updated_at = now;
          if (sourceStoragePath && !existingNode.sources.includes(sourceStoragePath)) {
            existingNode.sources.push(sourceStoragePath);
          }
          writeNodeFile(existingNode.filePath, existingNode);

          const hash = computeContentHash(existingNode.filePath);
          const entry = index.nodes.find((n) => n.id === toUpdate.existingId);
          if (entry) {
            entry.body = existingNode.body;
            entry.content_hash = hash;
            entry.updated_at = now;
            entry.sources = existingNode.sources;
          }

          titleToId.set(toUpdate.title, toUpdate.existingId);
          sessionNodeIds.add(toUpdate.existingId);
          nodesUpdated++;
        }

        // Create edges
        for (const proposed of extraction.proposed_edges) {
          const fromId = titleToId.get(proposed.from_title);
          const toId = proposed.to_id ?? (proposed.to_title ? titleToId.get(proposed.to_title) : undefined);
          if (!fromId || !toId || fromId === toId) continue;

          const edgeId = deterministicEdgeId(fromId, toId, proposed.type);
          addEdgeEntry(index, {
            id: edgeId,
            from: fromId,
            to: toId,
            type: proposed.type,
            weight: proposed.weight,
          });

          // Also add edge to the source node's frontmatter
          const fromEntry = index.nodes.find((n) => n.id === fromId);
          if (fromEntry) {
            const fromFilePath = join(nsRoot, fromEntry.file);
            try {
              const fromNode = readAllNodeFiles(nodesDir).find((n) => n.id === fromId);
              if (fromNode && !fromNode.edges.some((e) => e.to === toId && e.type === proposed.type)) {
                fromNode.edges.push({ to: toId, type: proposed.type, weight: proposed.weight });
                writeNodeFile(fromNode.filePath, fromNode);
              }
            } catch {
              // skip
            }
          }

          edgesCreated++;
        }

        // Create source node
        const sourceTitle = basename(sourcePath).replace(/\.[^.]+$/, '');
        const existingSourceNode = existingNodes.find(
          (n) => n.type === 'source' && n.title.toLowerCase() === sourceTitle.toLowerCase(),
        );
        let sourceNodeId: string | undefined;
        if (existingSourceNode) {
          sourceNodeId = existingSourceNode.id;
        } else {
          const srcId = randomUUID();
          const srcNode: NodeFile = {
            id: srcId,
            type: 'source',
            namespace,
            authority,
            sources: sourceStoragePath ? [sourceStoragePath] : [],
            edges: [],
            last_confirmed_at: now,
            created_at: now,
            updated_at: now,
            title: sourceTitle,
            body: `# ${sourceTitle}\n\nSource document: ${sourcePath}`,
            filePath: '',
          };
          const filename = resolveNodeFilename(sourceTitle, sourceNodesDir);
          const filePath = join(sourceNodesDir, filename);
          srcNode.filePath = filePath;
          writeNodeFile(filePath, srcNode);

          const hash = computeContentHash(filePath);
          upsertNodeEntry(index, {
            id: srcId, title: sourceTitle, type: 'source',
            file: nodeRelativePath(filePath, nsRoot), body: srcNode.body,
            content_hash: hash, sources: srcNode.sources, authority,
            last_confirmed_at: now, created_at: now, updated_at: now,
          });
          sourceNodeId = srcId;
          titleToId.set(sourceTitle, srcId);
          nodesCreated++;
        }

        // Collect auto-generated edges to persist to both graph.json and node frontmatter
        const pendingFrontmatterEdges = new Map<string, EdgeRef[]>();

        const addAutoEdge = (fromId: string, toId: string, type: EdgeType, weight: number) => {
          const edgeId = deterministicEdgeId(fromId, toId, type);
          if (!index.edges.some((e) => e.id === edgeId)) {
            addEdgeEntry(index, { id: edgeId, from: fromId, to: toId, type, weight });
            edgesCreated++;
          }
          // Queue for frontmatter persistence
          if (!pendingFrontmatterEdges.has(fromId)) pendingFrontmatterEdges.set(fromId, []);
          pendingFrontmatterEdges.get(fromId)!.push({ to: toId, type, weight });
        };

        // Auto-create derived_from edges to source node
        // Only for nodes created/updated in THIS session.
        // Section nodes get at most one derived_from edge (to their original source).
        if (sourceNodeId) {
          // Build a type lookup for all known nodes
          const nodeTypeMap = new Map<string, NodeType>();
          for (const n of existingNodes) nodeTypeMap.set(n.id, n.type);
          for (const p of extraction.proposed_nodes) {
            const nid = titleToId.get(p.title);
            if (nid) nodeTypeMap.set(nid, p.type);
          }

          for (const nodeId of sessionNodeIds) {
            if (nodeId === sourceNodeId) continue;
            const nodeType = nodeTypeMap.get(nodeId);

            // Section nodes: skip if they already have a derived_from edge to any source
            if (nodeType === 'section') {
              const alreadyDerived = index.edges.some(
                (e) => e.from === nodeId && e.type === 'derived_from',
              );
              if (alreadyDerived) continue;
            }

            addAutoEdge(nodeId, sourceNodeId, 'derived_from', 1.0);
          }
        }

        // Auto-create extends (child→parent) and defines (parent→child) edges for section hierarchy
        for (const proposed of extraction.proposed_nodes) {
          if (proposed.type !== 'section' || !proposed.parent_section_title) continue;
          const childId = titleToId.get(proposed.title);
          const parentId = titleToId.get(proposed.parent_section_title);
          if (!childId || !parentId || childId === parentId) continue;

          addAutoEdge(childId, parentId, 'extends', 1.0);
          addAutoEdge(parentId, childId, 'defines', 1.0);
        }

        // Persist auto-generated edges to node frontmatter so they survive rebuildGraphIndex
        if (pendingFrontmatterEdges.size > 0) {
          const allNodes = readAllNodeFiles(nodesDir);
          for (const [nodeId, newEdges] of pendingFrontmatterEdges) {
            const node = allNodes.find((n) => n.id === nodeId);
            if (!node) continue;
            let modified = false;
            for (const edge of newEdges) {
              if (!node.edges.some((e) => e.to === edge.to && e.type === edge.type)) {
                node.edges.push(edge);
                modified = true;
              }
            }
            if (modified) writeNodeFile(node.filePath, node);
          }
        }

        writeGraphIndex(ikaiDir, index);

        fmt.success({
          source_storage: sourceStoragePath,
          nodes_created: nodesCreated,
          nodes_updated: nodesUpdated,
          edges_created: edgesCreated,
        });
        return;
      }

      // ── Fallback: cloud store (backward compat) ──────────────────────────────
      const auth = requireAuth();
      const namespace = opts.namespace;
      if (!namespace) {
        fmt.error('VALIDATION_ERROR', 'No namespace detected. Run from inside a namespace dir or pass --namespace.');
        return;
      }
      if (!isValidNamespace(namespace)) {
        fmt.error('VALIDATION_ERROR', namespaceError(namespace));
        return;
      }

      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      if (!store.isOnline) {
        fmt.error('OFFLINE', 'Cloud store is unreachable. Ingest requires cloud connectivity.');
        return;
      }

      const tier = await checkAuthority(store, auth.username, namespace);
      if (!isWriteAllowed(tier)) {
        fmt.error('NAMESPACE_DENIED', `No write access to namespace ${namespace}`);
        return;
      }

      // Store raw source with dedup check
      let sourceId: string;
      try {
        const sourceResult = await storeRawSource(store, sourcePath, namespace, auth.username);
        sourceId = sourceResult.source.id;
      } catch (err) {
        fmt.error('UNKNOWN', `Failed to store raw source: ${String(err)}`);
        return;
      }

      // Load existing nodes for diff/dedup
      const existingResult = await store.listNodesByNamespace(namespace);
      const existingNodes = existingResult.data ?? [];
      const existingByTitle = new Map(
        existingNodes.map((n) => [n.title.toLowerCase().trim(), n]),
      );

      const diff = computeNodeDiff(extraction.proposed_nodes, existingNodes, existingByTitle, sourceId);

      const now = new Date().toISOString();
      let nodesCreated = 0;
      let nodesUpdated = 0;
      const dedupCandidates: Array<{ existing_id: string; existing_title: string; action: string }> = [];
      const titleToId = new Map<string, string>(existingNodes.map((n) => [n.title, n.id]));

      for (const proposed of diff.toCreate) {
        const result = await store.createNode({
          namespace, type: proposed.type, title: proposed.title,
          body: proposed.body ?? null, sources: [sourceId],
          authority: auth.username, last_confirmed_at: now,
        });
        if (result.data) {
          titleToId.set(proposed.title, result.data.id);
          nodesCreated++;
          await renderWikiPage(result.data, namespace);
        }
      }

      for (const toUpdate of diff.toUpdate) {
        const result = await store.updateNode(toUpdate.existingId, { body: toUpdate.body ?? null });
        if (result.data) {
          titleToId.set(toUpdate.title, toUpdate.existingId);
          nodesUpdated++;
          await renderWikiPage(result.data, namespace);
        }
        dedupCandidates.push({ existing_id: toUpdate.existingId, existing_title: toUpdate.title, action: 'merged' });
      }

      for (const skip of diff.toSkip) {
        dedupCandidates.push({ existing_id: skip.existingId, existing_title: skip.title, action: 'created_new' });
      }

      let edgesCreated = 0;
      for (const proposed of extraction.proposed_edges) {
        const fromId = titleToId.get(proposed.from_title);
        const toId = proposed.to_id ?? (proposed.to_title ? titleToId.get(proposed.to_title) : undefined);
        if (!fromId || !toId || fromId === toId) continue;

        const result = await store.createEdge({
          from_node: fromId, to_node: toId, type: proposed.type,
          weight: proposed.weight, authored_by: auth.username, namespace,
        });
        if (result.data) {
          edgesCreated++;
          if (proposed.type === 'supports' || proposed.type === 'derived_from') {
            await store.updateNode(toId, { last_confirmed_at: now });
          }
        }
      }

      const sourceTitle = basename(sourcePath).replace(/\.[^.]+$/, '');
      let sourceNodeId: string | undefined;
      const existingSource = existingNodes.find(
        (n) => n.type === 'source' && n.title.toLowerCase() === sourceTitle.toLowerCase(),
      );
      if (existingSource) {
        sourceNodeId = existingSource.id;
      } else {
        const srcResult = await store.createNode({
          namespace, type: 'source', title: sourceTitle,
          body: `Source document: ${sourcePath}`, sources: [sourceId],
          authority: auth.username, last_confirmed_at: now,
        });
        if (srcResult.data) {
          sourceNodeId = srcResult.data.id;
          titleToId.set(sourceTitle, sourceNodeId);
          nodesCreated++;
          await renderWikiPage(srcResult.data, namespace);
        }
      }

      if (sourceNodeId) {
        for (const [, nodeId] of titleToId) {
          if (nodeId === sourceNodeId) continue;
          await store.createEdge({
            from_node: nodeId, to_node: sourceNodeId, type: 'derived_from',
            weight: 1.0, authored_by: auth.username, namespace,
          });
          edgesCreated++;
        }
      }

      for (const proposed of extraction.proposed_nodes) {
        if (proposed.type !== 'section' || !proposed.parent_section_title) continue;
        const childId = titleToId.get(proposed.title);
        const parentId = titleToId.get(proposed.parent_section_title);
        if (!childId || !parentId || childId === parentId) continue;
        await store.createEdge({
          from_node: childId, to_node: parentId, type: 'extends',
          weight: 1.0, authored_by: auth.username, namespace,
        });
        edgesCreated++;
      }

      await store.appendLog({
        operation: 'ingest', namespace, target_id: sourceId,
        actor: auth.username,
        payload: { source_path: sourcePath, nodes_created: nodesCreated, edges_created: edgesCreated },
      });

      await appendLogEntry({
        operation: 'ingest', actor: auth.username, namespace,
        targetIds: [sourceId], timestamp: now,
      });

      fmt.success({
        source_id: sourceId,
        nodes_created: nodesCreated,
        nodes_updated: nodesUpdated,
        edges_created: edgesCreated,
        wiki_pages_rendered: nodesCreated + nodesUpdated,
        dedup_candidates: dedupCandidates,
      });
    });
}
