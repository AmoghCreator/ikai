import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';
import { registerMutationTools } from './tools/mutations.js';
import { registerTraversalTools } from './tools/traversal.js';
import { registerMaintenanceTools } from './tools/maintenance.js';

// ── MCP Server bootstrap — T084 ───────────────────────────────────────────────

const server = new McpServer({
  name: 'ikai',
  version: '0.1.0',
});

// Register all tools
registerMutationTools(server);
registerTraversalTools(server);
registerMaintenanceTools(server);

// ── Resources — T089 ──────────────────────────────────────────────────────────

server.resource(
  'ikai_index',
  new ResourceTemplate('ikai://index', { list: undefined }),
  async (_uri) => {
    const indexPath = join(homedir(), '.ikai-data', 'wiki', 'index.md');
    const content = existsSync(indexPath)
      ? readFileSync(indexPath, 'utf-8')
      : '# IKAI Index\n\nNo namespaces mounted yet. Run `ikai mount` to load namespaces.';
    return {
      contents: [{ uri: 'ikai://index', mimeType: 'text/markdown', text: content }],
    };
  },
);

// ── Start server ───────────────────────────────────────────────────────────────

const transport = new StdioServerTransport();
await server.connect(transport);

process.stderr.write('IKAI MCP server started on stdio\n');
