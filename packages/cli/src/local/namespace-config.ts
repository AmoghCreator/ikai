import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join, dirname, resolve } from 'path';
import type { NamespaceConfig } from '../schema/types.js';

const IKAI_DIR = '.ikai';
const CONFIG_FILE = 'config.yaml';

/**
 * Read .ikai/config.yaml from a namespace root directory.
 */
export function readNamespaceConfig(namespaceRoot: string): NamespaceConfig {
  const filePath = join(namespaceRoot, IKAI_DIR, CONFIG_FILE);
  const raw = readFileSync(filePath, 'utf-8');
  return parseConfigYaml(raw);
}

/**
 * Write .ikai/config.yaml to a namespace root directory.
 */
export function writeNamespaceConfig(namespaceRoot: string, config: NamespaceConfig): void {
  const dir = join(namespaceRoot, IKAI_DIR);
  mkdirSync(dir, { recursive: true });
  const filePath = join(dir, CONFIG_FILE);
  writeFileSync(filePath, stringifyConfigYaml(config), 'utf-8');
}

/**
 * Walk up directory tree from cwd to find the namespace root (.ikai/config.yaml).
 */
export function findNamespaceRoot(startDir?: string): string | null {
  let dir = resolve(startDir ?? process.cwd());

  // Prevent infinite loop
  for (let i = 0; i < 100; i++) {
    const candidate = join(dir, IKAI_DIR, CONFIG_FILE);
    if (existsSync(candidate)) return dir;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

/**
 * Check if a directory is an initialized namespace.
 */
export function isNamespaceDir(dir: string): boolean {
  return existsSync(join(dir, IKAI_DIR, CONFIG_FILE));
}

// ── Minimal YAML parser/serializer for config.yaml ──────────────────────────

function parseConfigYaml(content: string): NamespaceConfig {
  const config: NamespaceConfig = {
    namespace: '',
    remote: null,
    source_of_truth: 'local',
    created_at: '',
    last_synced_at: null,
  };

  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx < 0) continue;

    const key = trimmed.slice(0, colonIdx).trim();
    let value: string | null = trimmed.slice(colonIdx + 1).trim();

    // Handle quoted strings
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (value === 'null' || value === '~' || value === '') value = null;

    switch (key) {
      case 'namespace': config.namespace = value ?? ''; break;
      case 'remote': config.remote = value; break;
      case 'source_of_truth': config.source_of_truth = (value === 'remote' ? 'remote' : 'local'); break;
      case 'created_at': config.created_at = value ?? ''; break;
      case 'last_synced_at': config.last_synced_at = value; break;
    }
  }

  return config;
}

function stringifyConfigYaml(config: NamespaceConfig): string {
  const lines: string[] = [];
  lines.push(`namespace: "${config.namespace}"`);
  lines.push(config.remote ? `remote: "${config.remote}"` : 'remote: null');
  lines.push(`source_of_truth: "${config.source_of_truth}"`);
  lines.push(`created_at: "${config.created_at}"`);
  lines.push(config.last_synced_at ? `last_synced_at: "${config.last_synced_at}"` : 'last_synced_at: null');
  return lines.join('\n') + '\n';
}
