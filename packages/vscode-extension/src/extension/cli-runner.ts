import { spawn } from 'child_process';
import * as vscode from 'vscode';
import { homedir } from 'os';
import { join } from 'path';
import { existsSync } from 'fs';

export interface CliResult {
  success: boolean;
  data: Record<string, unknown> | null;
  error: string | null;
}

/** Resolve the ikai binary path. Checks (in order):
 * 1. VS Code setting `ikai.cliPath`
 * 2. Common install locations (~/.local/bin/ikai, npx-style)
 * 3. Falls back to bare `ikai` (relies on PATH)
 */
function resolveCliPath(): string {
  const configured = vscode.workspace.getConfiguration('ikai').get<string>('cliPath');
  if (configured) return configured;

  const localBin = join(homedir(), '.local', 'bin', 'ikai');
  if (existsSync(localBin)) return localBin;

  return 'ikai';
}

/**
 * CLI subprocess runner — T065
 * Spawns `ikai <args> --json` and parses stdout.
 * Uses shell: true so the user's PATH (including mise, nvm, etc.) is available.
 */
export async function runIkaiCli(args: string[]): Promise<CliResult> {
  const cliPath = resolveCliPath();
  const cwd = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  return new Promise((resolve) => {
    const child = spawn(cliPath, [...args, '--json'], {
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: true,
      ...(cwd ? { cwd } : {}),
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString(); });
    child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });

    child.on('close', (code) => {
      try {
        const parsed = JSON.parse(stdout) as Record<string, unknown>;
        if (parsed.status === 'error') {
          resolve({ success: false, data: null, error: String(parsed.message ?? stderr) });
        } else {
          resolve({ success: true, data: parsed, error: null });
        }
      } catch {
        resolve({ success: false, data: null, error: stderr || `Exit code ${code}` });
      }
    });

    child.on('error', (err) => {
      resolve({ success: false, data: null, error: err.message });
    });
  });
}
