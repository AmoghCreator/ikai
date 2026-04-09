import { spawn } from 'child_process';

export interface CliResult {
  success: boolean;
  data: Record<string, unknown> | null;
  error: string | null;
}

/**
 * CLI subprocess runner — T065
 * Spawns `ikai <args> --json` and parses stdout.
 */
export async function runIkaiCli(args: string[]): Promise<CliResult> {
  return new Promise((resolve) => {
    const child = spawn('ikai', [...args, '--json'], {
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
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
