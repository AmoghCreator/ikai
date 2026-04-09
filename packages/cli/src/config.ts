export interface IkaiConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
}

export function getConfig(): IkaiConfig {
  const supabaseUrl = process.env['SUPABASE_URL'] ?? process.env['IKAI_SUPABASE_URL'] ?? '';
  const supabaseAnonKey =
    process.env['SUPABASE_ANON_KEY'] ?? process.env['IKAI_SUPABASE_ANON_KEY'] ?? '';

  if (!supabaseUrl) {
    process.stderr.write(
      'Error: SUPABASE_URL environment variable is not set.\n' +
        'Set SUPABASE_URL (or IKAI_SUPABASE_URL) to your Supabase project URL.\n',
    );
    process.exit(1);
  }

  if (!supabaseAnonKey) {
    process.stderr.write(
      'Error: SUPABASE_ANON_KEY environment variable is not set.\n' +
        'Set SUPABASE_ANON_KEY (or IKAI_SUPABASE_ANON_KEY) to your Supabase anon key.\n',
    );
    process.exit(1);
  }

  return { supabaseUrl, supabaseAnonKey };
}
