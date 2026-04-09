import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runCli } from '../runner.js';
import { z } from 'zod';

/**
 * Traversal tools — T087
 */
export function registerTraversalTools(server: McpServer): void {
  server.tool(
    'ikai_traverse',
    'Run a graph traversal algorithm from a node. Returns nodes and edges within the traversal boundary.',
    {
      node_id: z.string().describe('Starting node UUID'),
      algorithm: z.enum(['bfs', 'dfs', 'khop', 'shortest-path']),
      depth: z.number().int().min(1).max(10).optional().describe('Max traversal depth'),
      k: z.number().int().min(1).max(5).optional().describe('Hop count for khop'),
      direction: z.enum(['inbound', 'outbound', 'both']).optional(),
      to_node: z.string().optional().describe('Target node for shortest-path'),
    },
    async (params) => {
      const args = ['traverse', params.node_id, '--algo', params.algorithm];
      if (params.depth) args.push('--depth', String(params.depth));
      if (params.k) args.push('--k', String(params.k));
      if (params.direction) args.push('--direction', params.direction);
      if (params.to_node) args.push('--to', params.to_node);
      return runCli(args);
    },
  );

  server.tool(
    'ikai_parents',
    'Get all parent nodes (incoming edges) for a node. Shows provenance.',
    { node_id: z.string().describe('Node UUID') },
    async (params) => runCli(['parents', params.node_id]),
  );

  server.tool(
    'ikai_children',
    'Get all child nodes (outgoing edges) for a node.',
    { node_id: z.string().describe('Node UUID') },
    async (params) => runCli(['children', params.node_id]),
  );

  server.tool(
    'ikai_hubs',
    'Get the most important nodes in a namespace by PageRank/degree centrality.',
    {
      namespace: z.string().describe('Namespace to analyze'),
      limit: z.number().int().min(1).max(50).optional().describe('Number of hubs to return'),
    },
    async (params) => {
      const args = ['hubs', '--namespace', params.namespace];
      if (params.limit) args.push('--limit', String(params.limit));
      return runCli(args);
    },
  );

  server.tool(
    'ikai_explain',
    'Get a summary of a node: body, provenance, confidence, and top connected neighbors.',
    { node_id: z.string().describe('Node UUID') },
    async (params) => runCli(['explain', params.node_id]),
  );

  server.tool(
    'ikai_context',
    'Assemble the optimal node set for LLM prompt context around a topic node.',
    {
      node_id: z.string().describe('Central node UUID'),
      max_tokens: z.number().int().optional().describe('Approximate token budget for context'),
    },
    async (params) => {
      const args = ['context', params.node_id];
      if (params.max_tokens) {
        // Rough estimate: ~100 tokens per node
        const maxNodes = Math.max(1, Math.floor(params.max_tokens / 100));
        args.push('--max-nodes', String(maxNodes));
      }
      return runCli(args);
    },
  );
}
