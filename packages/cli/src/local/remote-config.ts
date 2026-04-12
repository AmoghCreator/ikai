import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { homedir } from 'os';
import { join } from 'path';
import type { RemotesConfig, RemoteEntry } from '../schema/types.js';

const CONFIG_DIR = join(homedir(), '.ikai-data');
const REMOTES_FILE = join(CONFIG_DIR, 'remotes.json');

/**
 * Read the global remotes config. Returns empty config if missing.
 */
export function readRemotesConfig(): RemotesConfig {
  try {
    if (existsSync(REMOTES_FILE)) {
      const raw = readFileSync(REMOTES_FILE, 'utf-8');
      return JSON.parse(raw) as RemotesConfig;
    }
  } catch {
    // malformed — treat as empty
  }
  return { default: null, remotes: {} };
}

/**
 * Write the remotes config with restricted permissions (0o600).
 */
export function writeRemotesConfig(config: RemotesConfig): void {
  mkdirSync(CONFIG_DIR, { recursive: true });
  writeFileSync(REMOTES_FILE, JSON.stringify(config, null, 2), { mode: 0o600 });
}

/**
 * Add a named remote. If it's the first remote, it becomes the default.
 */
export function addRemote(name: string, url: string, anonKey: string): void {
  const config = readRemotesConfig();
  config.remotes[name] = { url, anon_key: anonKey };
  if (config.default === null) {
    config.default = name;
  }
  writeRemotesConfig(config);
}

/**
 * Remove a named remote.
 */
export function removeRemote(name: string): boolean {
  const config = readRemotesConfig();
  if (!(name in config.remotes)) return false;
  delete config.remotes[name];
  if (config.default === name) {
    const remaining = Object.keys(config.remotes);
    config.default = remaining.length > 0 ? (remaining[0] ?? null) : null;
  }
  writeRemotesConfig(config);
  return true;
}

/**
 * List all remotes.
 */
export function listRemotes(): RemotesConfig {
  return readRemotesConfig();
}

/**
 * Get a specific remote by name.
 */
export function getRemote(name: string): RemoteEntry | undefined {
  const config = readRemotesConfig();
  return config.remotes[name];
}

/**
 * Get the default remote.
 */
export function getDefaultRemote(): { name: string; entry: RemoteEntry } | null {
  const config = readRemotesConfig();
  const entry = config.default ? config.remotes[config.default] : undefined;
  if (!config.default || !entry) return null;
  return { name: config.default, entry };
}

/**
 * Set the default remote.
 */
export function setDefaultRemote(name: string): boolean {
  const config = readRemotesConfig();
  if (!(name in config.remotes)) return false;
  config.default = name;
  writeRemotesConfig(config);
  return true;
}
