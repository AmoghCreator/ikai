import { appendFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';

function getLogPath(): string {
  const dir = join(homedir(), '.ikai-data');
  mkdirSync(dir, { recursive: true });
  return join(dir, 'log.md');
}

export interface LogEntry {
  operation: string;
  actor: string;
  namespace: string;
  targetIds: string[];
  timestamp: string;
  detail?: string;
}

/**
 * Append-only log.md writer — T037
 * Called by every mutation command.
 */
export async function appendLogEntry(entry: LogEntry): Promise<void> {
  const logPath = getLogPath();
  const ids = entry.targetIds.join(', ');
  const detail = entry.detail ? ` — ${entry.detail}` : '';
  const line = `| ${entry.timestamp} | ${entry.operation} | ${entry.actor} | ${entry.namespace} | ${ids} |${detail}\n`;

  // Initialize log with header if it doesn't exist or is empty
  try {
    const { statSync } = await import('fs');
    const stat = statSync(logPath);
    if (stat.size === 0) {
      appendFileSync(logPath, '# IKAI Operation Log\n\n| Timestamp | Operation | Actor | Namespace | Target IDs |\n|-----------|-----------|-------|-----------|------------|\n');
    }
  } catch {
    appendFileSync(logPath, '# IKAI Operation Log\n\n| Timestamp | Operation | Actor | Namespace | Target IDs |\n|-----------|-----------|-------|-----------|------------|\n');
  }

  appendFileSync(logPath, line, 'utf-8');
}
