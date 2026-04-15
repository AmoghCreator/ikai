import { Command } from 'commander';
import { join } from 'path';
import { OutputFormatter } from '../output/formatter.js';
import { requireAuth } from '../auth/token.js';
import { resolveIdentity } from '../auth/identity.js';
import { checkAuthority, isWriteAllowed } from '../auth/authority.js';
import { getStore } from '../index.js';
import { program } from '../index.js';
import {
  findNamespaceRoot,
  readGraphIndex,
  writeGraphIndex,
  upsertNodeEntry,
  readNodeFile,
  writeNodeFile,
  computeContentHash,
  resolveNodeFilename,
  nodeRelativePath,
} from '../local/index.js';

export function registerUpdateCommands(prog: Command): void {
  const update = prog.command('update').description('Update nodes in the knowledge graph');

  update
    .command('node <id>')
    .description("Update a node's mutable fields")
    .option('--title <title>', 'New title')
    .option('--body <md>', 'New markdown body')
    .option('--json', 'Output as JSON')
    .action(async (id: string, opts: {
      title?: string;
      body?: string;
      json?: boolean;
    }) => {
      const fmt = new OutputFormatter(opts.json ?? false);

      if (opts.title !== undefined && !opts.title.trim()) {
        fmt.error('VALIDATION_ERROR', 'Title must be non-empty');
        return;
      }
      if (opts.title === undefined && opts.body === undefined) {
        fmt.error('VALIDATION_ERROR', 'No update fields provided. Use --title or --body.');
        return;
      }

      // Try local-first
      const nsRoot = findNamespaceRoot();
      if (nsRoot) {
        const ikaiDir = join(nsRoot, '.ikai');
        const index = readGraphIndex(ikaiDir);
        const entry = index.nodes.find((n) => n.id === id);
        if (!entry) {
          fmt.error('NODE_NOT_FOUND', `Node ${id} not found in local graph`);
          return;
        }

        const filePath = join(nsRoot, entry.file);
        const node = readNodeFile(filePath);
        const now = new Date().toISOString();

        if (opts.title !== undefined) {
          node.title = opts.title.trim();
          // Update H1 heading in body
          node.body = node.body.replace(/^#\s+.+$/m, `# ${node.title}`) || `# ${node.title}\n`;
        }
        if (opts.body !== undefined) {
          // Replace body content below the H1 heading
          const h1Match = node.body.match(/^#\s+.+$/m);
          node.body = h1Match ? `${h1Match[0]}\n\n${opts.body}` : `# ${node.title}\n\n${opts.body}`;
        }
        node.updated_at = now;

        // Handle title change → rename file
        let newFilePath = filePath;
        if (opts.title !== undefined) {
          const nodesDir = join(nsRoot, 'nodes');
          const newFilename = resolveNodeFilename(node.title, nodesDir, filePath);
          newFilePath = join(nodesDir, newFilename);
          if (newFilePath !== filePath) {
            const { unlinkSync } = await import('fs');
            writeNodeFile(newFilePath, node);
            unlinkSync(filePath);
            node.filePath = newFilePath;
          } else {
            writeNodeFile(filePath, node);
          }
        } else {
          writeNodeFile(filePath, node);
        }

        // Update graph.json
        const hash = computeContentHash(newFilePath);
        upsertNodeEntry(index, {
          ...entry,
          title: node.title,
          body: node.body,
          content_hash: hash,
          updated_at: now,
          file: nodeRelativePath(newFilePath, nsRoot),
        });
        writeGraphIndex(ikaiDir, index);

        fmt.success({ node: { id, updated_at: now } });
        return;
      }

      // Fallback: cloud store
      const auth = requireAuth();
      const store = getStore(program);
      if (!store) { fmt.error('OFFLINE', 'Store not available'); return; }

      const nodeResult = await store.getNode(id);
      if (!nodeResult.data) {
        fmt.error('NODE_NOT_FOUND', `Node ${id} not found`);
        return;
      }

      const tier = await checkAuthority(store, auth.username, nodeResult.data.namespace);
      if (!isWriteAllowed(tier)) {
        fmt.error('NAMESPACE_DENIED', `No write access to namespace ${nodeResult.data.namespace}`);
        return;
      }

      const updatePayload: Record<string, unknown> = {};
      if (opts.title !== undefined) updatePayload['title'] = opts.title.trim();
      if (opts.body !== undefined) updatePayload['body'] = opts.body;

      const result = await store.updateNode(id, updatePayload as import('../schema/types.js').UpdateNodeInput);
      if (!result.data) {
        fmt.error(result.error?.code ?? 'UNKNOWN', result.error?.message ?? 'Unknown error');
        return;
      }

      await store.appendLog({
        operation: 'update_node',
        namespace: nodeResult.data.namespace,
        target_id: id,
        actor: auth.username,
        payload: updatePayload,
      });

      fmt.success({ node: { id: result.data.id, updated_at: result.data.updated_at } });
    });
}
