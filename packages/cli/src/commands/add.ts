import { Command } from 'commander';
import { randomUUID } from 'crypto';
import { join } from 'path';
import { OutputFormatter } from '../output/formatter.js';
import { requireAuth } from '../auth/token.js';
import { resolveIdentity } from '../auth/identity.js';
import { checkAuthority, isWriteAllowed } from '../auth/authority.js';
import { createProposal } from '../auth/proposals.js';
import { isValidNamespace, isValidUuid, namespaceError } from '../schema/validation.js';
import type { NodeType, EdgeType, NodeFile, EdgeRef } from '../schema/types.js';
import { getStore } from '../index.js';
import { program } from '../index.js';
import {
  findNamespaceRoot,
  readNamespaceConfig,
  readGraphIndex,
  writeGraphIndex,
  upsertNodeEntry,
  addEdgeEntry,
  deterministicEdgeId,
  writeNodeFile,
  readNodeFile,
  resolveNodeFilename,
  computeContentHash,
  nodeRelativePath,
} from '../local/index.js';

export function registerAddCommands(prog: Command): void {
  const add = prog.command('add').description('Add nodes or edges to the knowledge graph');

  // ── add node ────────────────────────────────────────────────────────────────
  add
    .command('node')
    .description('Create a single knowledge node')
    .requiredOption('--title <title>', 'Node title')
    .requiredOption('--type <type>', 'Node type: concept|entity|claim|source|question|synthesis')
    .option('--namespace <ns>', 'Target namespace (defaults to local .ikai/config.yaml)')
    .option('--body <md>', 'Markdown body content')
    .option('--json', 'Output as JSON')
    .action(async (opts: {
      title: string;
      type: string;
      namespace?: string;
      body?: string;
      json?: boolean;
    }) => {
      const fmt = new OutputFormatter(opts.json ?? false);

      const validTypes: NodeType[] = ['concept', 'entity', 'claim', 'source', 'question', 'synthesis', 'section'];
      if (!validTypes.includes(opts.type as NodeType)) {
        fmt.error('VALIDATION_ERROR', `Invalid type: ${opts.type}. Valid: ${validTypes.join('|')}`);
        return;
      }
      if (!opts.title.trim()) {
        fmt.error('VALIDATION_ERROR', 'Title must be non-empty');
        return;
      }

      // Try local-first: detect namespace root
      const nsRoot = findNamespaceRoot();
      if (nsRoot) {
        const config = readNamespaceConfig(nsRoot);
        const namespace = opts.namespace ?? config.namespace;
        const identity = resolveIdentity();
        const authority = identity.username;
        const now = new Date().toISOString();
        const id = randomUUID();

        const node: NodeFile = {
          id,
          type: opts.type as NodeType,
          namespace,
          authority,
          sources: [],
          edges: [],
          last_confirmed_at: now,
          created_at: now,
          updated_at: now,
          title: opts.title.trim(),
          body: opts.body ? `# ${opts.title.trim()}\n\n${opts.body}` : `# ${opts.title.trim()}\n`,
          filePath: '', // set below
        };

        const nodesDir = join(nsRoot, 'nodes');
        const filename = resolveNodeFilename(opts.title.trim(), nodesDir);
        const filePath = join(nodesDir, filename);
        node.filePath = filePath;

        writeNodeFile(filePath, node);

        // Update graph.json
        const ikaiDir = join(nsRoot, '.ikai');
        const index = readGraphIndex(ikaiDir);
        const hash = computeContentHash(filePath);
        upsertNodeEntry(index, {
          id,
          title: opts.title.trim(),
          type: opts.type as NodeType,
          file: nodeRelativePath(filePath, nsRoot),
          body: node.body,
          content_hash: hash,
          sources: [],
          authority,
          last_confirmed_at: now,
          created_at: now,
          updated_at: now,
        });
        writeGraphIndex(ikaiDir, index);

        fmt.success({
          node: { id, namespace, type: opts.type, title: opts.title.trim() },
        });
        return;
      }

      // Fallback: cloud store (backward compat)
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

      const tier = await checkAuthority(store, auth.username, namespace);
      if (!isWriteAllowed(tier)) {
        if (tier === 'DENIED') {
          fmt.error('NAMESPACE_DENIED', `No access to namespace ${namespace}`);
          return;
        }
        const proposal = await createProposal(
          store,
          auth.username,
          auth.namespace_root + '/proposals',
          namespace,
          { title: opts.title, type: opts.type as NodeType, body: opts.body ?? null },
          `Add node "${opts.title}"`,
        );
        fmt.success({ status: 'ok', proposal_created: true, ...proposal });
        return;
      }

      const now = new Date().toISOString();
      const result = await store.createNode({
        namespace,
        type: opts.type as NodeType,
        title: opts.title.trim(),
        body: opts.body ?? null,
        sources: [],
        authority: auth.username,
        last_confirmed_at: now,
      });

      if (!result.data) {
        fmt.error(result.error?.code ?? 'UNKNOWN', result.error?.message ?? 'Unknown error');
        return;
      }

      await store.appendLog({
        operation: 'add_node',
        namespace,
        target_id: result.data.id,
        actor: auth.username,
        payload: { title: opts.title, type: opts.type },
      });

      fmt.success({
        node: {
          id: result.data.id,
          namespace: result.data.namespace,
          type: result.data.type,
          title: result.data.title,
        },
      });
    });

  // ── add edge ────────────────────────────────────────────────────────────────
  add
    .command('edge')
    .description('Create a typed relationship between two nodes')
    .requiredOption('--from <id>', 'Source node UUID')
    .requiredOption('--to <id>', 'Target node UUID')
    .requiredOption('--type <type>', 'Edge type: contradicts|supports|defines|extends|derived_from|mentions|proposes_change_to')
    .option('--weight <float>', 'Relationship strength [0.0–1.0]', '0.5')
    .option('--json', 'Output as JSON')
    .action(async (opts: {
      from: string;
      to: string;
      type: string;
      weight: string;
      json?: boolean;
    }) => {
      const fmt = new OutputFormatter(opts.json ?? false);

      if (!isValidUuid(opts.from)) {
        fmt.error('VALIDATION_ERROR', `Invalid from node ID: ${opts.from}`);
        return;
      }
      if (!isValidUuid(opts.to)) {
        fmt.error('VALIDATION_ERROR', `Invalid to node ID: ${opts.to}`);
        return;
      }
      if (opts.from === opts.to) {
        fmt.error('SELF_LOOP', 'Cannot create self-loop edges');
        return;
      }

      const weight = parseFloat(opts.weight);
      if (weight < 0 || weight > 1) {
        fmt.error('VALIDATION_ERROR', 'Weight must be between 0.0 and 1.0');
        return;
      }

      const validEdgeTypes = ['contradicts', 'supports', 'defines', 'extends', 'derived_from', 'mentions', 'proposes_change_to'];
      if (!validEdgeTypes.includes(opts.type)) {
        fmt.error('VALIDATION_ERROR', `Invalid edge type: ${opts.type}`);
        return;
      }

      // Try local-first
      const nsRoot = findNamespaceRoot();
      if (nsRoot) {
        const ikaiDir = join(nsRoot, '.ikai');
        const index = readGraphIndex(ikaiDir);

        // Find the source node file to add edge to its frontmatter
        const fromEntry = index.nodes.find((n) => n.id === opts.from);
        if (!fromEntry) {
          fmt.error('NODE_NOT_FOUND', `Source node ${opts.from} not found in local graph`);
          return;
        }

        const fromFilePath = join(nsRoot, fromEntry.file);
        const fromNode = readNodeFile(fromFilePath);

        // Add edge to frontmatter
        const newEdge: EdgeRef = {
          to: opts.to,
          type: opts.type as EdgeType,
          weight,
        };
        fromNode.edges.push(newEdge);
        fromNode.updated_at = new Date().toISOString();
        writeNodeFile(fromFilePath, fromNode);

        // Update graph.json
        const edgeId = deterministicEdgeId(opts.from, opts.to, opts.type as EdgeType);
        addEdgeEntry(index, {
          id: edgeId,
          from: opts.from,
          to: opts.to,
          type: opts.type as EdgeType,
          weight,
        });

        // Update content hash for source node
        const hash = computeContentHash(fromFilePath);
        const nodeIdx = index.nodes.findIndex((n) => n.id === opts.from);
        if (nodeIdx >= 0) {
          const nodeEntry = index.nodes[nodeIdx];
          if (nodeEntry) {
            nodeEntry.content_hash = hash;
            nodeEntry.updated_at = fromNode.updated_at;
          }
        }

        writeGraphIndex(ikaiDir, index);

        fmt.success({
          edge: { id: edgeId, from: opts.from, to: opts.to, type: opts.type },
        });
        return;
      }

      // Fallback: cloud store
      const auth = requireAuth();
      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const fromNode = await store.getNode(opts.from);
      if (!fromNode.data) {
        fmt.error('NODE_NOT_FOUND', `Source node ${opts.from} not found`);
        return;
      }

      const tier = await checkAuthority(store, auth.username, fromNode.data.namespace);
      if (!isWriteAllowed(tier)) {
        fmt.error('NAMESPACE_DENIED', `No write access to namespace ${fromNode.data.namespace}`);
        return;
      }

      const result = await store.createEdge({
        from_node: opts.from,
        to_node: opts.to,
        type: opts.type as EdgeType,
        weight,
        authored_by: auth.username,
        namespace: fromNode.data.namespace,
      });

      if (!result.data) {
        fmt.error(result.error?.code ?? 'UNKNOWN', result.error?.message ?? 'Unknown error');
        return;
      }

      if (opts.type === 'supports' || opts.type === 'derived_from') {
        await store.updateNode(opts.to, { last_confirmed_at: new Date().toISOString() });
      }

      await store.appendLog({
        operation: 'add_edge',
        namespace: fromNode.data.namespace,
        target_id: result.data.id,
        actor: auth.username,
        payload: { from: opts.from, to: opts.to, type: opts.type },
      });

      fmt.success({
        edge: {
          id: result.data.id,
          from: result.data.from_node,
          to: result.data.to_node,
          type: result.data.type,
        },
      });
    });
}
