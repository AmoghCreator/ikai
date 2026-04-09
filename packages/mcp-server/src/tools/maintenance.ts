import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runCli } from '../runner.js';
import { z } from 'zod';

/**
 * Maintenance tools — T088
 */
export function registerMaintenanceTools(server: McpServer): void {
  server.tool(
    'ikai_lint',
    'Run a health check on the knowledge graph and return a structured report of issues.',
    {
      namespace: z.string().optional().describe('Namespace to lint'),
      suggest: z.boolean().optional().describe('Include suggested questions'),
    },
    async (params) => {
      const args = ['lint'];
      if (params.namespace) args.push('--namespace', params.namespace);
      if (params.suggest) args.push('--suggest');
      return runCli(args);
    },
  );

  server.tool(
    'ikai_render',
    'Regenerate wiki pages from graph state.',
    {
      node_id: z.string().optional().describe('Node UUID to render'),
      all: z.boolean().optional().describe('Render all nodes'),
      namespace: z.string().optional().describe('Namespace for --all'),
    },
    async (params) => {
      if (params.all) {
        const args = ['render', '--all'];
        if (params.namespace) args.push('--namespace', params.namespace);
        return runCli(args);
      }
      if (params.node_id) {
        return runCli(['render', params.node_id]);
      }
      return { isError: true, content: [{ type: 'text' as const, text: 'Provide node_id or set all=true' }] };
    },
  );

  server.tool(
    'ikai_sync',
    'Pull updates from all subscribed namespaces. Authority-aware merge.',
    {},
    async () => runCli(['sync']),
  );

  server.tool(
    'ikai_publish',
    'Publish a namespace to the subscriptions registry.',
    { namespace: z.string().describe('Namespace to publish') },
    async (params) => runCli(['publish', params.namespace]),
  );
}
