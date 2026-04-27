import { Command } from 'commander';
import { OutputFormatter } from '../output/formatter.js';
import { BANNER } from '../output/banner.js';

export function registerMetaCommands(program: Command): void {
  // --version is handled by Commander automatically via program.version()
  // This registers the help command explicitly and adds a version command

  program
    .command('version')
    .description('Show ikai version')
    .option('--json', 'Output as JSON')
    .action((opts: { json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);
      const version = '0.1.0';
      if (!opts.json) process.stdout.write(BANNER + '\n');
      fmt.success({ version });
    });
}
