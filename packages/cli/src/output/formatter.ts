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

/**
 * Formatters for CLI output.
 * --json produces machine-readable JSON to stdout.
 * Default produces human-readable text.
 */
export class OutputFormatter {
  constructor(private readonly jsonMode: boolean) {}

  success<T extends Record<string, unknown>>(payload: T): void {
    if (this.jsonMode) {
      process.stdout.write(JSON.stringify({ status: 'ok', ...payload }, null, 2) + '\n');
    } else {
      this.humanSuccess(payload);
    }
  }

  error(code: string, message: string): void {
    if (this.jsonMode) {
      process.stdout.write(JSON.stringify({ status: 'error', code, message }, null, 2) + '\n');
    } else {
      process.stderr.write(`Error [${code}]: ${message}\n`);
    }
    process.exit(1);
  }

  private humanSuccess(payload: Record<string, unknown>): void {
    // Simple recursive pretty-print for human mode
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
