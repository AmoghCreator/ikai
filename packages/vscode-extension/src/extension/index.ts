import * as vscode from 'vscode';
import { IKAIGraphPanel } from './graph-panel.js';
import { registerIkaiCommands } from './commands.js';
import { registerLanguageModelTools } from './lm-tools.js';
import { registerChatParticipant } from './chat-participant.js';
import { getOutputChannel, log } from './output-channel.js';

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(getOutputChannel());
  log('IKAI extension activated');
  const ns = vscode.workspace.getConfiguration('ikai').get<string>('defaultNamespace', '');
  log(`ikai.defaultNamespace setting: ${ns ? JSON.stringify(ns) : '(empty — not set)'}`);
  registerIkaiCommands(context);
  registerLanguageModelTools(context);
  registerChatParticipant(context);
}

export function deactivate(): void {
  // Cleanup on deactivation
}
