import { spawn } from 'child_process';
import * as vscode from 'vscode';
import { homedir } from 'os';
import { join, delimiter } from 'path';
import { existsSync } from 'fs';

export interface CliResult {
  success: boolean;
  data: Record<string, unknown> | null;
  error: string | null;
}

/** Resolve the ikai binary path. Checks (in order):
 * 1. VS Code setting `ikai.cliPath`
 * 2. Common install locations (~/.local/bin/ikai, mise installs, npm global)
 * 3. Falls back to bare `ikai` (relies on PATH)
 */
function resolveCliPath(): string {
  const configured = vscode.workspace.getConfiguration('ikai').get<string>('cliPath');
  if (configured) return configured;

  const home = homedir();
  const candidates = [
    join(home, '.local', 'bin', 'ikai'),
    join(home, '.local', 'share', 'mise', 'shims', 'ikai'),
    join(home, '.npm-global', 'bin', 'ikai'),
    '/usr/local/bin/ikai',
    '/usr/bin/ikai',
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }

  return 'ikai';
}

/**
 * Build an augmented PATH that includes common tool-manager bin directories
 * so that /bin/sh (used by shell:true) can resolve the ikai binary even when
 * VS Code's extension host inherits a minimal environment.
 */
function buildEnvWithExtendedPath(): NodeJS.ProcessEnv {
  const home = homedir();
  const extra = [
    join(home, '.local', 'bin'),
    join(home, '.local', 'share', 'mise', 'shims'),
    join(home, '.npm-global', 'bin'),
    '/usr/local/bin',
  ];
  const current = process.env.PATH ?? '';
  const combined = [...extra, current].join(delimiter);
  return { ...process.env, PATH: combined };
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
      env: buildEnvWithExtendedPath(),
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
