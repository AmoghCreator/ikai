import { Command } from 'commander';
import { getRemote, getDefaultRemote } from '../local/remote-config.js';
import { findNamespace, registerNamespace } from '../local/namespace-registry.js';
import { writeNamespaceConfig } from '../local/namespace-config.js';
import { writeGraphIndex, emptyIndex, upsertNodeEntry, addEdgeEntry } from '../local/graph-index.js';
import { writeNodeFile, resolveNodeFilename, computeContentHash } from '../local/node-file.js';
import { loadAuth } from '../auth/token.js';
import { CloudStore } from '../store/cloud.js';
import { join } from 'path';
import { mkdirSync, existsSync } from 'fs';

export function registerCloneCommand(program: Command): void {
  program
    .command('clone <namespace>')
    .description('Clone a remote namespace locally')
    .option('--remote <name>', 'Remote to clone from (default: default remote)')
    .option('--path <dir>', 'Directory to clone into (default: namespace slug in cwd)')
    .option('--json', 'Output as JSON')
    .action(async (namespace: string, options) => {
      const auth = loadAuth();
      if (!auth?.access_token) {
        if (options.json) {
          process.stdout.write(JSON.stringify({ error: 'Not authenticated. Run `ikai login` first.' }) + '\n');
        } else {
          process.stderr.write('Error: Not authenticated. Run `ikai login` first.\n');
        }
        process.exitCode = 1;
        return;
      }

      // Check if already cloned
      const existing = findNamespace(namespace);
      if (existing) {
        const msg = `Namespace ${namespace} already exists locally at ${existing.path}`;
        if (options.json) {
          process.stdout.write(JSON.stringify({ error: msg }) + '\n');
        } else {
          process.stderr.write(`Error: ${msg}\n`);
        }
        process.exitCode = 1;
        return;
      }

      // Resolve remote
      let remoteName: string;
      let remoteUrl: string;
      let remoteKey: string;
      if (options.remote) {
        const entry = getRemote(options.remote);
        if (!entry) {
          const msg = `Remote "${options.remote}" not found. Run \`ikai remote add\` first.`;
          if (options.json) {
            process.stdout.write(JSON.stringify({ error: msg }) + '\n');
          } else {
            process.stderr.write(`Error: ${msg}\n`);
          }
          process.exitCode = 1;
          return;
        }
        remoteName = options.remote;
        remoteUrl = entry.url;
        remoteKey = entry.anon_key;
      } else {
        const def = getDefaultRemote();
        if (!def) {
          if (options.json) {
            process.stdout.write(JSON.stringify({ error: 'No remote configured. Run `ikai remote add` first.' }) + '\n');
          } else {
            process.stderr.write('Error: No remote configured. Run `ikai remote add` first.\n');
          }
          process.exitCode = 1;
          return;
        }
        remoteName = def.name;
        remoteUrl = def.entry.url;
        remoteKey = def.entry.anon_key;
      }

      const cloud = new CloudStore(remoteUrl, remoteKey, auth.access_token);

      // Fetch remote data
      const [nodesResult, edgesResult] = await Promise.all([
        cloud.listNodesByNamespace(namespace),
        cloud.listEdgesByNamespace(namespace),
      ]);

      if (nodesResult.error || !nodesResult.data) {
        const msg = nodesResult.error?.message ?? 'Failed to fetch remote nodes';
        if (options.json) {
          process.stdout.write(JSON.stringify({ error: msg }) + '\n');
        } else {
          process.stderr.write(`Error: ${msg}\n`);
        }
        process.exitCode = 1;
        return;
      }

      const remoteNodes = nodesResult.data;
      const remoteEdges = edgesResult.data ?? [];

      // Determine target directory
      const slug = namespace.replace(/^@/, '').replace(/\//g, '-');
      const targetDir = options.path ? join(process.cwd(), options.path) : join(process.cwd(), slug);

      if (existsSync(targetDir) && existsSync(join(targetDir, '.ikai'))) {
        const msg = `Directory ${targetDir} already contains an ikai namespace`;
        if (options.json) {
          process.stdout.write(JSON.stringify({ error: msg }) + '\n');
        } else {
          process.stderr.write(`Error: ${msg}\n`);
        }
        process.exitCode = 1;
        return;
      }

      // Create directory structure
      const ikaiDir = join(targetDir, '.ikai');
      const nodesDir = join(targetDir, 'nodes');
      const sourcesDir = join(ikaiDir, 'sources');
      mkdirSync(ikaiDir, { recursive: true });
      mkdirSync(nodesDir, { recursive: true });
      mkdirSync(sourcesDir, { recursive: true });

      // Build graph index and write node files
      const index = emptyIndex(namespace);

      // Build edges-by-node map
      const edgesByNode = new Map<string, Array<{ to: string; type: string; weight: number }>>();
      for (const edge of remoteEdges) {
        const list = edgesByNode.get(edge.from_node) ?? [];
        list.push({ to: edge.to_node, type: edge.type, weight: edge.weight });
        edgesByNode.set(edge.from_node, list);
      }

      for (const node of remoteNodes) {
        const nodeEdges = edgesByNode.get(node.id) ?? [];
        const filename = resolveNodeFilename(node.title, nodesDir, undefined);
        const filePath = join(nodesDir, filename);
        const relPath = `nodes/${filename}`;

        writeNodeFile(filePath, {
          id: node.id,
          type: node.type,
          namespace,
          authority: node.authority,
          sources: node.sources,
          edges: nodeEdges.map((e) => ({ to: e.to, type: e.type as import('../schema/types.js').EdgeType, weight: e.weight })),
          last_confirmed_at: node.last_confirmed_at,
          created_at: node.created_at,
          updated_at: node.updated_at,
          title: node.title,
          body: node.body ?? '',
          filePath,
        });

        const contentHash = computeContentHash(filePath);

        upsertNodeEntry(index, {
          id: node.id,
          title: node.title,
          type: node.type,
          file: relPath,
          body: node.body ?? '',
          content_hash: contentHash,
          sources: node.sources,
          authority: node.authority,
          last_confirmed_at: node.last_confirmed_at,
          created_at: node.created_at,
          updated_at: node.updated_at,
        });
      }

      // Add edges to index
      for (const edge of remoteEdges) {
        addEdgeEntry(index, {
          id: edge.id,
          from: edge.from_node,
          to: edge.to_node,
          type: edge.type,
          weight: edge.weight,
        });
      }

      index.generated_at = new Date().toISOString();
      writeGraphIndex(ikaiDir, index);

      // Write config.yaml
      writeNamespaceConfig(targetDir, {
        namespace,
        remote: remoteName,
        source_of_truth: 'remote',
        created_at: new Date().toISOString(),
        last_synced_at: new Date().toISOString(),
      });

      // Register in namespace registry
      registerNamespace(namespace, targetDir, remoteName);

      if (options.json) {
        process.stdout.write(JSON.stringify({
          namespace,
          path: targetDir,
          nodes: remoteNodes.length,
          edges: remoteEdges.length,
        }, null, 2) + '\n');
      } else {
        process.stdout.write(`Cloned ${namespace} into ${targetDir}\n`);
        process.stdout.write(`  ${remoteNodes.length} nodes, ${remoteEdges.length} edges\n`);
      }
    });
}
