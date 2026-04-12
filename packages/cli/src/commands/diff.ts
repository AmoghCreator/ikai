import { Command } from 'commander';
import { join } from 'path';
import { OutputFormatter } from '../output/formatter.js';
import {
  findNamespaceRoot,
  readGraphIndex,
  readNodeFile,
} from '../local/index.js';
import { computeLocalDiff } from '../sync/diff-engine.js';

export function registerDiffCommand(prog: Command): void {
  prog
    .command('diff [node-file]')
    .description('Show specific changes for a node file')
    .option('--json', 'Output as JSON')
    .action(async (nodeFile: string | undefined, opts: { json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);

      const nsRoot = findNamespaceRoot();
      if (!nsRoot) {
        fmt.error('CONTEXT_FILE_NOT_FOUND', 'Not inside an ikai namespace. Run `ikai init` first.');
        return;
      }

      const ikaiDir = join(nsRoot, '.ikai');
      const index = readGraphIndex(ikaiDir);

      if (nodeFile) {
        // Show diff for a single file
        const filePath = join(nsRoot, nodeFile);
        let node;
        try {
          node = readNodeFile(filePath);
        } catch (err) {
          fmt.error('VALIDATION_ERROR', `Cannot read ${nodeFile}: ${String(err)}`);
          return;
        }

        const indexEntry = index.nodes.find((n) => n.id === node.id);
        if (!indexEntry) {
          fmt.success({ file: nodeFile, status: 'new', diff: 'Entire file is new (not in graph.json)' });
          return;
        }

        const changes: Record<string, unknown> = {};
        if (node.title !== indexEntry.title) {
          changes['title'] = { old: indexEntry.title, new: node.title };
        }
        if (node.body !== indexEntry.body) {
          changes['body'] = { old: indexEntry.body, new: node.body };
        }

        // Edge changes
        const indexEdges = index.edges
          .filter((e) => e.from === node.id)
          .map((e) => `${e.to}:${e.type}:${e.weight}`);
        const fileEdges = node.edges
          .filter((e) => e.to)
          .map((e) => `${e.to}:${e.type}:${e.weight ?? 0.5}`);

        const addedEdges = fileEdges.filter((e) => !indexEdges.includes(e));
        const removedEdges = indexEdges.filter((e) => !fileEdges.includes(e));
        if (addedEdges.length > 0 || removedEdges.length > 0) {
          changes['edges'] = { added: addedEdges.length, removed: removedEdges.length };
        }

        if (Object.keys(changes).length === 0) {
          fmt.success({ file: nodeFile, status: 'unchanged' });
          return;
        }

        fmt.success({ file: nodeFile, status: 'modified', changes });
        return;
      }

      // Show all diffs
      const diff = computeLocalDiff(nsRoot);
      const allDiffs: Array<Record<string, unknown>> = [];

      for (const entry of [...diff.modified, ...diff.new_nodes, ...diff.deleted]) {
        allDiffs.push({
          file: entry.file,
          status: entry.status,
          title: entry.title,
          changes: entry.changes,
        });
      }

      if (allDiffs.length === 0) {
        if (opts.json) {
          fmt.success({ diffs: [], message: 'No changes' });
        } else {
          process.stdout.write('No changes detected.\n');
        }
        return;
      }

      if (opts.json) {
        fmt.success({ diffs: allDiffs });
        return;
      }

      // Human-readable
      for (const d of allDiffs) {
        process.stdout.write(`${d['status']}  ${d['file']}  ${(d['changes'] as string[])?.join(', ') ?? ''}\n`);
      }
    });
}
