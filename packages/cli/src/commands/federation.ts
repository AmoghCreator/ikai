import { Command } from 'commander';
import { OutputFormatter } from '../output/formatter.js';
import { requireAuth } from '../auth/token.js';
import { isValidNamespace } from '../schema/validation.js';
import { computeSnapshotDiff } from '../graph/diff.js';
import { getStore } from '../index.js';
import { program } from '../index.js';
import type { Node, Edge } from '../schema/types.js';

export function registerFederationCommands(prog: Command): void {
  // ── publish ───────────────────────────────────────────────────────────────────
  prog
    .command('publish <namespace>')
    .description('Publish a namespace to the subscriptions registry')
    .option('--json', 'Output as JSON')
    .action(async (namespace: string, opts: { json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      const auth = requireAuth();

      if (!isValidNamespace(namespace)) {
        fmt.error('VALIDATION_ERROR', `Invalid namespace format: ${namespace}`);
        return;
      }

      // Stub: in full implementation, would check lint gate (zero critical issues) first
      fmt.success({ status: 'ok', namespace, published_by: auth.username });
    });

  // ── subscribe ─────────────────────────────────────────────────────────────────
  prog
    .command('subscribe <namespace>')
    .description('Subscribe to a remote namespace')
    .option('--json', 'Output as JSON')
    .action(async (namespace: string, opts: { json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      const auth = requireAuth();

      if (!isValidNamespace(namespace)) {
        fmt.error('VALIDATION_ERROR', `Invalid namespace format: ${namespace}`);
        return;
      }

      // Stub: in full implementation, would add to subscriptions table and pull initial snapshot
      fmt.success({ status: 'ok', namespace, subscriber: auth.username });
    });

  // ── sync ──────────────────────────────────────────────────────────────────────
  prog
    .command('sync')
    .description('Pull updates from all subscribed namespaces')
    .option('--json', 'Output as JSON')
    .action(async (opts: { json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      requireAuth();

      // Stub: in full implementation, would pull diffs and apply
      fmt.success({
        synced_namespaces: [],
      });
    });
}
