import * as vscode from 'vscode';
import { IKAIGraphPanel } from './graph-panel.js';
import { runIkaiCli } from './cli-runner.js';

/**
 * Register VS Code commands — T072
 */
export function registerIkaiCommands(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('ikai.openGraphPanel', () => {
      const namespace = vscode.workspace
        .getConfiguration('ikai')
        .get<string>('defaultNamespace', '');
      if (!namespace) {
        void vscode.window.showWarningMessage('Set ikai.defaultNamespace in settings to open the graph panel.');
        return;
      }
      IKAIGraphPanel.createOrSwitchToPanel(namespace);
    }),

    vscode.commands.registerCommand('ikai.attachToChat', async () => {
      const nodeId = await vscode.window.showInputBox({ prompt: 'Enter node ID to attach to chat' });
      if (!nodeId) return;

      const result = await runIkaiCli(['explain', nodeId]);
      if (!result.success) {
        void vscode.window.showErrorMessage(`Failed to fetch node: ${result.error}`);
        return;
      }

      void vscode.window.showInformationMessage(`Node context ready: ${nodeId.slice(0, 8)}`);
    }),
  );
}
