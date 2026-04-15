import { appendFileSync, mkdirSync, existsSync, statSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';

/**
 * Resolve the log path.
 * local-first: write to <namespaceRoot>/wiki/log.md when provided.
 * cloud / global: write to ~/.ikai-data/log.md.
 */
function getLogPath(wikiDir?: string): string {
  if (wikiDir) {
    mkdirSync(wikiDir, { recursive: true });
    return join(wikiDir, 'log.md');
  }
  const dir = join(homedir(), '.ikai-data');
  mkdirSync(dir, { recursive: true });
  return join(dir, 'log.md');
}

const LOG_HEADER = '# IKAI Operation Log\n\nParseable with: `grep "^## \\[" log.md | tail -10`\n\n';

function ensureHeader(logPath: string): void {
  try {
    if (existsSync(logPath) && statSync(logPath).size > 0) return;
  } catch {
    // file doesn't exist — will be created below
  }
  appendFileSync(logPath, LOG_HEADER, 'utf-8');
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
 * Format: ## [2026-04-12T14:23:00.000Z] ingest | detail
 * Parseable with: grep "^## \[" log.md | tail -10
 * Called by every mutation command.
 */
export async function appendLogEntry(entry: LogEntry, wikiDir?: string): Promise<void> {
  const logPath = getLogPath(wikiDir);
  ensureHeader(logPath);

  const detail = entry.detail ? ` | ${entry.detail}` : '';
  const ids = entry.targetIds.length > 0 ? ` | ids: ${entry.targetIds.slice(0, 5).join(', ')}${entry.targetIds.length > 5 ? ` +${entry.targetIds.length - 5} more` : ''}` : '';
  const heading = `## [${entry.timestamp}] ${entry.operation} | @${entry.actor} | ${entry.namespace}${detail}${ids}\n\n`;

  appendFileSync(logPath, heading, 'utf-8');
}
