import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runCli } from '../runner.js';
import { z } from 'zod';

/**
 * Mutation tools — T086
 * ikai_ingest, ikai_add_node, ikai_add_edge, ikai_update_node, ikai_remove
 */
export function registerMutationTools(server: McpServer): void {
  server.tool(
    'ikai_ingest',
    'Ingest a raw source document. Extracts entities, claims, and relationships, runs graph diff, creates/updates nodes and edges, renders wiki pages, updates index.',
    {
      source_path: z.string().describe('Local file path to the source document'),
      namespace: z.string().describe('Target namespace, e.g. @alice/research'),
      extracted: z.string().describe('Path to LLM extraction JSON file, or - for stdin'),
    },
    async (params) => runCli(['ingest', params.source_path, '--namespace', params.namespace, '--extracted', params.extracted]),
  );

  server.tool(
    'ikai_add_node',
    'Create a single knowledge node in the graph.',
    {
      title: z.string().describe('Short human-readable title'),
      type: z.enum(['concept', 'entity', 'claim', 'source', 'question', 'synthesis']).describe('Node type'),
      namespace: z.string().describe('Target namespace'),
      body: z.string().optional().describe('Markdown content (optional)'),
    },
    async (params) => {
      const args = ['add', 'node', '--title', params.title, '--type', params.type, '--namespace', params.namespace];
      if (params.body) args.push('--body', params.body);
      return runCli(args);
    },
  );

  server.tool(
    'ikai_add_edge',
    'Create a typed relationship between two nodes.',
    {
      from: z.string().describe('Source node ID (UUID)'),
      to: z.string().describe('Target node ID (UUID)'),
      type: z.enum(['contradicts', 'supports', 'defines', 'extends', 'derived_from', 'mentions', 'proposes_change_to']).describe('Edge type'),
      weight: z.number().min(0).max(1).optional().describe('Relationship strength (default 0.5)'),
    },
    async (params) => {
      const args = ['add', 'edge', '--from', params.from, '--to', params.to, '--type', params.type];
      if (params.weight !== undefined) args.push('--weight', String(params.weight));
      return runCli(args);
    },
  );

  server.tool(
    'ikai_update_node',
    "Update a node's mutable fields (title, body, confidence).",
    {
      id: z.string().describe('Node UUID'),
      title: z.string().optional(),
      body: z.string().optional(),
      confidence: z.number().min(0).max(1).optional(),
    },
    async (params) => {
      const args = ['update', 'node', params.id];
      if (params.title) args.push('--title', params.title);
      if (params.body) args.push('--body', params.body);
      if (params.confidence !== undefined) args.push('--confidence', String(params.confidence));
      return runCli(args);
    },
  );

  server.tool(
    'ikai_remove',
    'Remove a node or edge. Removing a node cascades to all connected edges.',
    {
      type: z.enum(['node', 'edge']).describe('Type to remove'),
      id: z.string().describe('UUID of the node or edge to remove'),
    },
    async (params) => runCli(['remove', params.type, params.id]),
  );
}
