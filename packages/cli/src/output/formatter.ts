export interface OutputSuccess<T> {
  status: 'ok';
  data: T;
}

export interface OutputError {
  status: 'error';
  code: string;
  message: string;
}

export type OutputResult<T> = OutputSuccess<T> | OutputError;

/** Shorten a UUID to its first 8 hex characters. */
export function shortId(id: string): string {
  return id.replace(/-/g, '').slice(0, 8);
}

/** Format a node for LLM consumption: "Title (shortId) [type]". */
export function llmNodeLabel(node: { id: string; title: string; type?: string }): string {
  const typeTag = node.type ? ` [${node.type}]` : '';
  return `${node.title} (${shortId(node.id)})${typeTag}`;
}

/** Truncate text to max chars, appending "…" if trimmed. */
export function truncateBody(text: string | null | undefined, max: number = 120): string {
  if (!text) return '';
  const oneLine = text.replace(/\n/g, ' ').trim();
  return oneLine.length <= max ? oneLine : oneLine.slice(0, max) + '…';
}

type OutputMode = 'human' | 'json' | 'llm';

/**
 * Formatters for CLI output.
 * --json produces machine-readable JSON to stdout.
 * --llm produces compact, title-centric output optimised for LLM context windows.
 * Default produces human-readable text.
 */
export class OutputFormatter {
  readonly mode: OutputMode;

  constructor(jsonMode: boolean, llmMode: boolean = false) {
    this.mode = llmMode ? 'llm' : jsonMode ? 'json' : 'human';
  }

  success<T extends Record<string, unknown>>(payload: T): void {
    switch (this.mode) {
      case 'json':
        process.stdout.write(JSON.stringify({ status: 'ok', ...payload }, null, 2) + '\n');
        break;
      case 'llm':
        process.stdout.write(JSON.stringify(this.compactForLlm(payload)) + '\n');
        break;
      default:
        this.humanSuccess(payload);
    }
  }

  error(code: string, message: string): void {
    if (this.mode === 'json' || this.mode === 'llm') {
      process.stdout.write(JSON.stringify({ status: 'error', code, message }) + '\n');
    } else {
      process.stderr.write(`Error [${code}]: ${message}\n`);
    }
    process.exit(1);
  }

  warn(code: string, message: string): void {
    if (this.mode === 'json') {
      process.stderr.write(JSON.stringify({ status: 'warning', code, message }, null, 2) + '\n');
    } else if (this.mode === 'llm') {
      process.stderr.write(JSON.stringify({ warning: message }) + '\n');
    } else {
      process.stderr.write(`\x1b[33mWarning [${code}]\x1b[0m: ${message}\n`);
    }
  }

  /** Recursively compact a payload for LLM consumption — replaces UUIDs with short IDs, truncates bodies. */
  private compactForLlm(obj: unknown): unknown {
    if (Array.isArray(obj)) {
      return obj.map((item) => this.compactForLlm(item));
    }
    if (typeof obj === 'object' && obj !== null) {
      const record = obj as Record<string, unknown>;
      const out: Record<string, unknown> = {};

      // If this object looks like a node (has id + title), inject a label field
      if (typeof record['id'] === 'string' && typeof record['title'] === 'string') {
        out['_label'] = llmNodeLabel(record as { id: string; title: string; type?: string });
      }

      for (const [key, value] of Object.entries(record)) {
        // Shorten UUID fields to 8 chars
        if (
          typeof value === 'string' &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
        ) {
          out[key] = shortId(value);
          continue;
        }
        // Truncate body/snippet fields
        if ((key === 'body' || key === 'snippet') && typeof value === 'string') {
          out[key] = truncateBody(value, 150);
          continue;
        }
        // Drop noisy timestamp fields
        if (['created_at', 'updated_at', 'last_confirmed_at'].includes(key)) {
          continue;
        }
        out[key] = this.compactForLlm(value);
      }
      return out;
    }
    return obj;
  }

  private humanSuccess(payload: Record<string, unknown>): void {
    this.printObject(payload, 0);
  }

  private printObject(obj: unknown, indent: number): void {
    const prefix = '  '.repeat(indent);
    if (Array.isArray(obj)) {
      for (const item of obj) {
        if (typeof item === 'object' && item !== null) {
          this.printObject(item, indent + 1);
          process.stdout.write('\n');
        } else {
          process.stdout.write(`${prefix}- ${String(item)}\n`);
        }
      }
    } else if (typeof obj === 'object' && obj !== null) {
      for (const [key, value] of Object.entries(obj)) {
        if (typeof value === 'object' && value !== null) {
          process.stdout.write(`${prefix}${key}:\n`);
          this.printObject(value, indent + 1);
        } else {
          process.stdout.write(`${prefix}${key}: ${String(value ?? '')}\n`);
        }
      }
    } else {
      process.stdout.write(`${prefix}${String(obj)}\n`);
    }
  }
}
