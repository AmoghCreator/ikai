import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync } from 'fs';
import { homedir } from 'os';
import { join, dirname } from 'path';
import type { NamespaceRegistry, NamespaceRegistryEntry } from '../schema/types.js';

const REGISTRY_DIR = join(homedir(), '.ikai-data');
const REGISTRY_FILE = join(REGISTRY_DIR, 'namespace-registry.json');

/**
 * Read the global namespace registry. Returns empty object if missing.
 */
export function readNamespaceRegistry(): NamespaceRegistry {
  try {
    if (existsSync(REGISTRY_FILE)) {
      const raw = readFileSync(REGISTRY_FILE, 'utf-8');
      return JSON.parse(raw) as NamespaceRegistry;
    }
  } catch {
    // malformed — treat as empty
  }
  return {};
}

/**
 * Write the namespace registry atomically (write tmp + rename).
 */
export function writeNamespaceRegistry(registry: NamespaceRegistry): void {
  mkdirSync(REGISTRY_DIR, { recursive: true });
  const tmpFile = REGISTRY_FILE + '.tmp';
  writeFileSync(tmpFile, JSON.stringify(registry, null, 2), 'utf-8');
  renameSync(tmpFile, REGISTRY_FILE);
}

/**
 * Register a namespace in the global registry.
 */
export function registerNamespace(namespace: string, path: string, remote: string | null): void {
  const registry = readNamespaceRegistry();
  registry[namespace] = {
    path,
    remote,
    created_at: new Date().toISOString(),
  };
  writeNamespaceRegistry(registry);
}

/**
 * Unregister a namespace from the global registry.
 */
export function unregisterNamespace(namespace: string): void {
  const registry = readNamespaceRegistry();
  delete registry[namespace];
  writeNamespaceRegistry(registry);
}

/**
 * List all registered namespaces.
 */
export function listNamespaces(): NamespaceRegistry {
  return readNamespaceRegistry();
}

/**
 * Find a namespace entry by name.
 */
export function findNamespace(namespace: string): NamespaceRegistryEntry | undefined {
  const registry = readNamespaceRegistry();
  return registry[namespace];
}
