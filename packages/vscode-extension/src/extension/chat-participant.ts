import * as vscode from 'vscode';
import { runIkaiCli } from './cli-runner.js';

/**
 * @ikai Chat Participant — T071
 */
export function registerChatParticipant(context: vscode.ExtensionContext): void {
  const participant = vscode.chat.createChatParticipant(
    'ikai.assistant',
    async (
      request: vscode.ChatRequest,
      _chatContext: vscode.ChatContext,
      response: vscode.ChatResponseStream,
      _token: vscode.CancellationToken,
    ) => {
      const query = request.prompt.trim();

      if (query.startsWith('traverse ') || query.startsWith('explain ')) {
        const parts = query.split(' ');
        const cmd = parts[0]!;
        const nodeId = parts[1];

        if (!nodeId) {
          response.markdown('Please provide a node ID.');
          return { metadata: { command: cmd } };
        }

        const result = await runIkaiCli([cmd, nodeId]);
        if (!result.success) {
          response.markdown(`Error: ${result.error}`);
        } else {
          response.markdown('```json\n' + JSON.stringify(result.data, null, 2) + '\n```');
        }
        return { metadata: { command: cmd } };
      }

      if (query.startsWith('lint')) {
        const result = await runIkaiCli(['lint', '--suggest']);
        if (!result.success) {
          response.markdown(`Error: ${result.error}`);
        } else {
          response.markdown('```json\n' + JSON.stringify(result.data, null, 2) + '\n```');
        }
        return { metadata: { command: 'lint' } };
      }

      response.markdown(
        'IKAI Knowledge Graph assistant. Commands:\n' +
        '- `traverse <node-id>` — traverse the graph from a node\n' +
        '- `explain <node-id>` — explain a node\n' +
        '- `lint` — run a health check\n',
      );
      return { metadata: { command: 'help' } };
    },
  );

  participant.followupProvider = {
    provideFollowups: () => [
      { prompt: 'lint', label: 'Run graph health check', command: 'lint' },
    ],
  };

  context.subscriptions.push(participant);
}
