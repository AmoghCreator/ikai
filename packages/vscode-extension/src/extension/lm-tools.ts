import * as vscode from 'vscode';
import { runIkaiCli } from './cli-runner.js';
import { IKAIGraphPanel } from './graph-panel.js';

/** Shared helper: run CLI and return result text or error text. */
async function cliTextResult(args: string[]): Promise<vscode.LanguageModelToolResult> {
  const result = await runIkaiCli(args);
  if (!result.success) {
    return new vscode.LanguageModelToolResult([
      new vscode.LanguageModelTextPart(`Error: ${result.error}`),
    ]);
  }
  return new vscode.LanguageModelToolResult([
    new vscode.LanguageModelTextPart(JSON.stringify(result.data, null, 2)),
  ]);
}

/**
 * Register Language Model Tools — T070
 * All graph operations are exposed as VS Code LM Tools so the agent never
 * needs to run terminal/CLI commands directly.
 */
export function registerLanguageModelTools(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.lm.registerTool('ikai_get_node', {
      async invoke(
        request: vscode.LanguageModelToolInvocationOptions<{ node_id: string }>,
      ): Promise<vscode.LanguageModelToolResult> {
        return cliTextResult(['explain', request.input.node_id, '--llm']);
      },
    }),

    vscode.lm.registerTool('ikai_get_context', {
      async invoke(
        request: vscode.LanguageModelToolInvocationOptions<{ node_id: string; max_nodes?: number }>,
      ): Promise<vscode.LanguageModelToolResult> {
        const args = ['context', request.input.node_id, '--llm'];
        if (request.input.max_nodes) args.push('--max-nodes', String(request.input.max_nodes));
        return cliTextResult(args);
      },
    }),

    vscode.lm.registerTool('ikai_resolve', {
      async invoke(
        request: vscode.LanguageModelToolInvocationOptions<{
          title: string;
          namespace?: string;
          exact?: boolean;
        }>,
      ): Promise<vscode.LanguageModelToolResult> {
        const args = ['resolve', request.input.title, '--llm'];
        if (request.input.namespace) args.push('--namespace', request.input.namespace);
        if (request.input.exact) args.push('--exact');
        return cliTextResult(args);
      },
    }),

    vscode.lm.registerTool('ikai_search', {
      async invoke(
        request: vscode.LanguageModelToolInvocationOptions<{
          query: string;
          limit?: number;
          namespace?: string;
        }>,
      ): Promise<vscode.LanguageModelToolResult> {
        const args = ['search', request.input.query, '--llm'];
        if (request.input.limit) args.push('--limit', String(request.input.limit));
        if (request.input.namespace) args.push('--namespace', request.input.namespace);
        return cliTextResult(args);
      },
    }),

    vscode.lm.registerTool('ikai_traverse', {
      async invoke(
        request: vscode.LanguageModelToolInvocationOptions<{
          node_id: string;
          algo: string;
          depth?: number;
          direction?: string;
          to?: string;
        }>,
      ): Promise<vscode.LanguageModelToolResult> {
        const args = [
          'traverse', request.input.node_id,
          '--algo', request.input.algo,
          '--depth', String(request.input.depth ?? 1),
          '--llm',
        ];
        if (request.input.direction) args.push('--direction', request.input.direction);
        if (request.input.to) args.push('--to', request.input.to);
        return cliTextResult(args);
      },
    }),

    vscode.lm.registerTool('ikai_highlight_traversal', {
      async invoke(
        request: vscode.LanguageModelToolInvocationOptions<{
          visited_node_ids: string[];
          cited_node_ids?: string[];
          path_edges?: { from: string; to: string }[];
        }>,
      ): Promise<vscode.LanguageModelToolResult> {
        const { visited_node_ids, cited_node_ids = [], path_edges = [] } = request.input;
        const panel = IKAIGraphPanel.currentPanel;
        if (!panel) {
          return new vscode.LanguageModelToolResult([
            new vscode.LanguageModelTextPart(
              'Graph panel is not open. Ask the user to run "IKAI: Show Knowledge Graph" first.',
            ),
          ]);
        }
        panel.sendHighlight({
          visitedNodeIds: visited_node_ids,
          citedNodeIds: cited_node_ids,
          pathEdges: path_edges,
        });
        return new vscode.LanguageModelToolResult([
          new vscode.LanguageModelTextPart(
            `Highlighted ${visited_node_ids.length} traversed node(s), ` +
            `${cited_node_ids.length} cited node(s), ` +
            `${path_edges.length} path edge(s) on the knowledge graph.`,
          ),
        ]);
      },
    }),
  );
}
