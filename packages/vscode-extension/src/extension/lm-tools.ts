import * as vscode from 'vscode';
import { runIkaiCli } from './cli-runner.js';
import { IKAIGraphPanel } from './graph-panel.js';

/**
 * Register Language Model Tools — T070
 * ikai_get_node and ikai_get_context per vscode-extension-contract.md
 */
export function registerLanguageModelTools(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.lm.registerTool('ikai_get_node', {
      async invoke(
        request: vscode.LanguageModelToolInvocationOptions<{ node_id: string }>,
      ): Promise<vscode.LanguageModelToolResult> {
        const result = await runIkaiCli(['explain', request.input.node_id]);
        if (!result.success) {
          return new vscode.LanguageModelToolResult([
            new vscode.LanguageModelTextPart(`Error: ${result.error}`),
          ]);
        }
        return new vscode.LanguageModelToolResult([
          new vscode.LanguageModelTextPart(JSON.stringify(result.data, null, 2)),
        ]);
      },
    }),

    vscode.lm.registerTool('ikai_get_context', {
      async invoke(
        request: vscode.LanguageModelToolInvocationOptions<{ node_id: string; max_nodes?: number }>,
      ): Promise<vscode.LanguageModelToolResult> {
        const args = ['context', request.input.node_id];
        if (request.input.max_nodes) args.push('--max-nodes', String(request.input.max_nodes));
        const result = await runIkaiCli(args);
        if (!result.success) {
          return new vscode.LanguageModelToolResult([
            new vscode.LanguageModelTextPart(`Error: ${result.error}`),
          ]);
        }
        return new vscode.LanguageModelToolResult([
          new vscode.LanguageModelTextPart(JSON.stringify(result.data, null, 2)),
        ]);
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
