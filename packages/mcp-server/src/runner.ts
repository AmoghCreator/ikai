import { spawn } from 'child_process';

export interface RunnerResult {
  [key: string]: unknown;
  isError: boolean;
  content: Array<{ type: 'text'; text: string }>;
}

/**
 * CLI subprocess runner — T085
 * Spawns `ikai <args> --json`, collects stdout, returns parsed JSON or isError response.
 */
export async function runCli(args: string[]): Promise<RunnerResult> {
  return new Promise((resolve) => {
    const child = spawn('ikai', [...args, '--json'], {
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    child.on('close', (code) => {
      const text = stdout.trim() || stderr.trim();

      if (code !== 0) {
        // Try to parse as JSON error
        try {
          const parsed = JSON.parse(text) as { status: string; code?: string; message?: string };
          if (parsed.status === 'error') {
            resolve({
              isError: true,
              content: [{ type: 'text', text: `Error [${parsed.code ?? 'UNKNOWN'}]: ${parsed.message ?? text}` }],
            });
            return;
          }
        } catch {
          // Fall through
        }
        resolve({
          isError: true,
          content: [{ type: 'text', text: `CLI exited with code ${code}: ${text}` }],
        });
        return;
      }

      resolve({
        isError: false,
        content: [{ type: 'text', text }],
      });
    });

    child.on('error', (err) => {
      resolve({
        isError: true,
        content: [{ type: 'text', text: `Failed to spawn CLI: ${err.message}` }],
      });
    });
  });
}
