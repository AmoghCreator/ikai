import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { homedir } from 'os';
import { join } from 'path';

export interface AuthData {
  access_token: string;
  refresh_token: string;
  provider: string;
  username: string;
  namespace_root: string;
  expires_at?: number;
}

const AUTH_DIR = join(homedir(), '.ikai-data');
const AUTH_FILE = join(AUTH_DIR, 'auth.json');

export function loadAuth(): AuthData | null {
  try {
    if (!existsSync(AUTH_FILE)) return null;
    const raw = readFileSync(AUTH_FILE, 'utf-8');
    return JSON.parse(raw) as AuthData;
  } catch {
    return null;
  }
}

export function saveAuth(data: AuthData): void {
  mkdirSync(AUTH_DIR, { recursive: true });
  writeFileSync(AUTH_FILE, JSON.stringify(data, null, 2), { mode: 0o600 });
}

export function clearAuth(): void {
  if (existsSync(AUTH_FILE)) {
    writeFileSync(AUTH_FILE, '{}', { mode: 0o600 });
  }
}

export function requireAuth(): AuthData {
  const auth = loadAuth();
  if (!auth || !auth.access_token) {
    process.stderr.write('Error [AUTH_REQUIRED]: Not authenticated. Run: ikai auth login\n');
    process.exit(1);
  }
  return auth;
}
