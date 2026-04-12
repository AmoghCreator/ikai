import { readFileSync, existsSync } from 'fs';
import { join, dirname, resolve } from 'path';

export interface IkaiContext {
  mount_namespaces: string[];
  readonly_namespaces: string[];
  active_skill?: string;
}

const CONTEXT_FILENAME = '.ikai-context.yaml';

/**
 * Parse a minimal YAML context file.
 * Only handles simple list format — avoids requiring a full YAML parser at startup.
 */
function parseContextYaml(content: string): IkaiContext {
  const context: IkaiContext = {
    mount_namespaces: [],
    readonly_namespaces: [],
  };

  let current: 'mount_namespaces' | 'readonly_namespaces' | null = null;

  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('mount_namespaces:')) {
      current = 'mount_namespaces';
    } else if (trimmed.startsWith('readonly_namespaces:')) {
      current = 'readonly_namespaces';
    } else if (trimmed.startsWith('active_skill:')) {
      context.active_skill = trimmed.replace('active_skill:', '').trim();
      current = null;
    } else if (trimmed.startsWith('- ') && current) {
      context[current].push(trimmed.slice(2).trim());
    } else if (trimmed && !trimmed.startsWith('#') && !trimmed.startsWith('-')) {
      current = null;
    }
  }

  return context;
}

/**
 * Walk up the directory tree from cwd to find namespace context.
 * Prefers .ikai/config.yaml (new local-first format); falls back to .ikai-context.yaml (legacy).
 */
export function findContextFile(startDir?: string): string | null {
  let dir = resolve(startDir ?? process.cwd());
  const root = parse(dir).root;

  while (true) {
    // Prefer new local-first config
    const newConfig = join(dir, '.ikai', 'config.yaml');
    if (existsSync(newConfig)) return newConfig;
    // Fall back to legacy context file
    const legacy = join(dir, CONTEXT_FILENAME);
    if (existsSync(legacy)) return legacy;
    const parent = dirname(dir);
    if (parent === dir || dir === root) break;
    dir = parent;
  }
  return null;
}

function parse(path: string): { root: string } {
  // Simple root extraction
  const match = path.match(/^([A-Za-z]:[/\\]|\/)/);
  return { root: match ? match[0]! : '/' };
}

export function loadContextFile(filePath?: string): IkaiContext | null {
  const path = filePath ?? findContextFile();
  if (!path) return null;
  try {
    const content = readFileSync(path, 'utf-8');
    // Detect if this is the new .ikai/config.yaml format
    if (path.endsWith('config.yaml') && content.includes('namespace:')) {
      const ns = content.match(/^namespace:\s*(.+)$/m)?.[1]?.trim();
      if (ns) {
        return { mount_namespaces: [ns], readonly_namespaces: [] };
      }
    }
    // Legacy format or fallback
    if (path.endsWith(CONTEXT_FILENAME)) {
      process.stderr.write(`Warning: .ikai-context.yaml is deprecated. Use \`ikai init\` to create a local namespace.\n`);
    }
    return parseContextYaml(content);
  } catch {
    return null;
  }
}
