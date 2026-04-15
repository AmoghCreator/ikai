import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { homedir, userInfo } from 'os';
import { join } from 'path';

export interface Identity {
  username: string;
  email: string | null;
}

const IDENTITY_DIR = join(homedir(), '.config', 'ikai');
const IDENTITY_FILE = join(IDENTITY_DIR, 'identity.yaml');

/**
 * Load the local identity from ~/.config/ikai/identity.yaml.
 * Returns null if the file does not exist.
 */
export function loadIdentity(): Identity | null {
  try {
    if (!existsSync(IDENTITY_FILE)) return null;
    const raw = readFileSync(IDENTITY_FILE, 'utf-8');
    return parseIdentityYaml(raw);
  } catch {
    return null;
  }
}

/**
 * Save local identity to ~/.config/ikai/identity.yaml.
 */
export function saveIdentity(identity: Identity): void {
  mkdirSync(IDENTITY_DIR, { recursive: true });
  writeFileSync(IDENTITY_FILE, stringifyIdentityYaml(identity), { mode: 0o600 });
}

/**
 * Get the system username as a fallback identity.
 * Uses OS user info (login name), which is how the shell prompt shows the username.
 */
export function getSystemUsername(): string {
  try {
    return userInfo().username;
  } catch {
    return 'local';
  }
}

/**
 * Resolve the current identity. Priority:
 * 1. IKAI_USERNAME env var (CI / overrides)
 * 2. ~/.config/ikai/identity.yaml
 * 3. System username from OS
 */
export function resolveIdentity(): Identity {
  // Env var override (for CI, scripts, etc.)
  const envUsername = process.env['IKAI_USERNAME'];
  if (envUsername) {
    return { username: envUsername, email: process.env['IKAI_EMAIL'] ?? null };
  }

  // Saved identity file
  const saved = loadIdentity();
  if (saved) return saved;

  // Fall back to system username
  return { username: getSystemUsername(), email: null };
}

/**
 * Check if identity has been explicitly configured (not just system fallback).
 */
export function isIdentityConfigured(): boolean {
  if (process.env['IKAI_USERNAME']) return true;
  return existsSync(IDENTITY_FILE);
}

export function getIdentityFilePath(): string {
  return IDENTITY_FILE;
}

// ── Minimal YAML parser/serializer ──────────────────────────────────────────

function parseIdentityYaml(content: string): Identity | null {
  let username: string | null = null;
  let email: string | null = null;

  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx < 0) continue;

    const key = trimmed.slice(0, colonIdx).trim();
    let value: string | null = trimmed.slice(colonIdx + 1).trim();

    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (value === 'null' || value === '~' || value === '') value = null;

    if (key === 'username') username = value;
    if (key === 'email') email = value;
  }

  if (!username) return null;
  return { username, email };
}

function stringifyIdentityYaml(identity: Identity): string {
  const lines: string[] = [];
  lines.push(`username: "${identity.username}"`);
  lines.push(identity.email ? `email: "${identity.email}"` : 'email: null');
  return lines.join('\n') + '\n';
}
