import * as vscode from 'vscode';
import { runIkaiCli } from './cli-runner.js';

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
  );
}
