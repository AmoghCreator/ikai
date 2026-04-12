import * as vscode from 'vscode';
import { existsSync, readFileSync } from 'fs';
import { join, dirname, resolve, parse as parsePath } from 'path';
import { IKAIGraphPanel } from './graph-panel.js';
import { runIkaiCli } from './cli-runner.js';
import { log } from './output-channel.js';

const CONTEXT_FILENAME = '.ikai-context.yaml';

/**
 * Mirror of CLI's findContextFile + first mount_namespace extraction.
 * Walks up from startDir looking for .ikai/config.yaml (new) or .ikai-context.yaml (legacy).
 */
function detectNamespaceFromContextFile(startDir: string): string | null {
  let dir = resolve(startDir);
  const root = parsePath(dir).root;
  while (true) {
    // Prefer new local-first config
    const newConfig = join(dir, '.ikai', 'config.yaml');
    if (existsSync(newConfig)) {
      log(`Found .ikai/config.yaml at: ${newConfig}`);
      try {
        const content = readFileSync(newConfig, 'utf-8');
        let ns = content.match(/^namespace:\s*(.+)$/m)?.[1]?.trim();
        if (ns) {
          if ((ns.startsWith('"') && ns.endsWith('"')) || (ns.startsWith("'") && ns.endsWith("'"))) {
            ns = ns.slice(1, -1);
          }
          return ns;
        }
        log(`.ikai/config.yaml found but no namespace entry`);
      } catch (err) {
        log(`Failed to read ${newConfig}: ${String(err)}`);
      }
    }
    // Fall back to legacy context file
    const candidate = join(dir, CONTEXT_FILENAME);
    if (existsSync(candidate)) {
      log(`Found ${CONTEXT_FILENAME} at: ${candidate}`);
      try {
        const content = readFileSync(candidate, 'utf-8');
        let inMountSection = false;
        for (const line of content.split('\n')) {
          const trimmed = line.trim();
          if (trimmed.startsWith('mount_namespaces:')) {
            inMountSection = true;
            continue;
          }
          // Any non-indented, non-list key ends the section
          if (trimmed && !trimmed.startsWith('-') && trimmed.includes(':')) {
            inMountSection = false;
          }
          if (inMountSection && /^- \S/.test(trimmed)) {
            return trimmed.slice(2).trim();
          }
        }
        log(`${CONTEXT_FILENAME} found but no mount_namespaces entries`);
      } catch (err) {
        log(`Failed to read ${candidate}: ${String(err)}`);
      }
      return null;
    }
    const parent = dirname(dir);
    if (parent === dir || dir === root) break;
    dir = parent;
  }
  log(`No namespace config found walking up from: ${startDir}`);
  return null;
}

/**
 * Resolve namespace: context file > VS Code setting.
 */
function resolveNamespace(): string | null {
  const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  if (workspaceRoot) {
    log(`Workspace root: ${workspaceRoot}`);
    const fromContext = detectNamespaceFromContextFile(workspaceRoot);
    if (fromContext) {
      log(`Auto-detected namespace from ${CONTEXT_FILENAME}: ${fromContext}`);
      return fromContext;
    }
  } else {
    log('No workspace folder open — skipping context file detection');
  }

  const setting = vscode.workspace.getConfiguration('ikai').get<string>('defaultNamespace', '');
  log(`Falling back to ikai.defaultNamespace setting: ${setting ? JSON.stringify(setting) : '(empty)'}`);
  return setting || null;
}

/**
 * Register VS Code commands — T072
 */
export function registerIkaiCommands(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('ikai.openGraphPanel', () => {
      log('ikai.openGraphPanel triggered');
      IKAIGraphPanel.createOrSwitchToPanel(context.extensionUri);
    }),

    vscode.commands.registerCommand('ikai.attachToChat', async (providedNodeId?: string) => {
      const nodeId = providedNodeId ?? await vscode.window.showInputBox({ prompt: 'Enter node ID to attach to chat' });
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
