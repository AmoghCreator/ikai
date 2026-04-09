import type * as vscode from 'vscode';
import { IKAIGraphPanel } from './graph-panel.js';
import { registerIkaiCommands } from './commands.js';
import { registerLanguageModelTools } from './lm-tools.js';
import { registerChatParticipant } from './chat-participant.js';

export function activate(context: vscode.ExtensionContext): void {
  registerIkaiCommands(context);
  registerLanguageModelTools(context);
  registerChatParticipant(context);
}

export function deactivate(): void {
  // Cleanup on deactivation
}
