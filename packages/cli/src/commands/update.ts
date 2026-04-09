import { Command } from 'commander';
import { OutputFormatter } from '../output/formatter.js';
import { requireAuth } from '../auth/token.js';
import { checkAuthority, isWriteAllowed } from '../auth/authority.js';
import { isValidConfidence } from '../schema/validation.js';
import { getStore } from '../index.js';
import { program } from '../index.js';

export function registerUpdateCommands(prog: Command): void {
  const update = prog.command('update').description('Update nodes in the knowledge graph');

  update
    .command('node <id>')
    .description("Update a node's mutable fields")
    .option('--title <title>', 'New title')
    .option('--body <md>', 'New markdown body')
    .option('--confidence <float>', 'New confidence score [0.0–1.0]')
    .option('--json', 'Output as JSON')
    .action(async (id: string, opts: {
      title?: string;
      body?: string;
      confidence?: string;
      json?: boolean;
    }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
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

      const update: Record<string, unknown> = {};
      if (opts.title !== undefined) {
        if (!opts.title.trim()) {
          fmt.error('VALIDATION_ERROR', 'Title must be non-empty');
          return;
        }
        update['title'] = opts.title.trim();
      }
      if (opts.body !== undefined) update['body'] = opts.body;
      if (opts.confidence !== undefined) {
        const conf = parseFloat(opts.confidence);
        if (!isValidConfidence(conf)) {
          fmt.error('VALIDATION_ERROR', 'Confidence must be between 0.0 and 1.0');
          return;
        }
        update['confidence'] = conf;
      }

      if (Object.keys(update).length === 0) {
        fmt.error('VALIDATION_ERROR', 'No update fields provided. Use --title, --body, or --confidence.');
        return;
      }

      const result = await store.updateNode(id, update as import('../schema/types.js').UpdateNodeInput);
      if (!result.data) {
        fmt.error(result.error?.code ?? 'UNKNOWN', result.error?.message ?? 'Unknown error');
        return;
      }

      await store.appendLog({
        operation: 'update_node',
        namespace: nodeResult.data.namespace,
        target_id: id,
        actor: auth.username,
        payload: update,
      });

      fmt.success({
        node: {
          id: result.data.id,
          updated_at: result.data.updated_at,
        },
      });
    });
}
