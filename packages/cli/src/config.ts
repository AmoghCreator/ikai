import { createInterface } from 'readline/promises';
import { stdin as input, stdout as output } from 'process';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { homedir } from 'os';
import { join } from 'path';

export interface IkaiConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
}

const CONFIG_DIR = join(homedir(), '.ikai-data');
const CONFIG_FILE = join(CONFIG_DIR, 'config.json');

function readSavedConfig(): Partial<IkaiConfig> {
  try {
    if (existsSync(CONFIG_FILE)) {
      const raw = readFileSync(CONFIG_FILE, 'utf-8');
      return JSON.parse(raw) as Partial<IkaiConfig>;
    }
  } catch {
    // malformed config file — treat as missing
  }
  return {};
}

function saveConfig(config: IkaiConfig): void {
  mkdirSync(CONFIG_DIR, { recursive: true });
  writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), { mode: 0o600 });
}

async function promptConfig(): Promise<IkaiConfig> {
  const rl = createInterface({ input, output });
  process.stdout.write('\nikai needs to connect to Supabase. Enter your project credentials.\n');
  process.stdout.write('These will be saved to ~/.ikai-data/config.json for future use.\n\n');

  const supabaseUrl = (await rl.question('Supabase Project URL: ')).trim();
  const supabaseAnonKey = (await rl.question('Supabase Anon Key:    ')).trim();
  rl.close();

  if (!supabaseUrl || !supabaseAnonKey) {
    process.stderr.write('Error: Both values are required.\n');
    process.exit(1);
  }

  const config: IkaiConfig = { supabaseUrl, supabaseAnonKey };
  saveConfig(config);
  process.stdout.write(`\nCredentials saved to ${CONFIG_FILE}\n\n`);
  return config;
}

export async function getConfig(): Promise<IkaiConfig | null> {
  // 1. Env vars take priority (CI / power-user overrides)
  const supabaseUrl =
    process.env['SUPABASE_URL'] ?? process.env['IKAI_SUPABASE_URL'];
  const supabaseAnonKey =
    process.env['SUPABASE_ANON_KEY'] ?? process.env['IKAI_SUPABASE_ANON_KEY'];

  if (supabaseUrl && supabaseAnonKey) {
    return { supabaseUrl, supabaseAnonKey };
  }

  // 2. Saved config file (~/.ikai-data/config.json)
  const saved = readSavedConfig();
  if (saved.supabaseUrl && saved.supabaseAnonKey) {
    return { supabaseUrl: saved.supabaseUrl, supabaseAnonKey: saved.supabaseAnonKey };
  }

  // 3. No remote configured — local-only mode
  return null;
}
