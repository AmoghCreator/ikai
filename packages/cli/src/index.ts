#!/usr/bin/env node
import { Command } from 'commander';
import { CloudStore } from './store/cloud.js';
import { LocalStore } from './store/local.js';
import { StoreRouter } from './store/index.js';
import { OutputFormatter } from './output/formatter.js';
import { getConfig } from './config.js';
import { loadAuth } from './auth/token.js';
import { loadContextFile } from './auth/context-file.js';
import { registerAuthCommands } from './commands/auth.js';
import { registerMetaCommands } from './commands/meta.js';
import { registerAddCommands } from './commands/add.js';
import { registerUpdateCommands } from './commands/update.js';
import { registerRemoveCommands } from './commands/remove.js';
import { registerIngestCommand } from './commands/ingest.js';
import { registerTraverseCommands } from './commands/traverse.js';
import { registerLintCommand } from './commands/lint.js';
import { registerRenderCommands } from './commands/render.js';
import { registerGrantCommands } from './commands/grant.js';
import { registerProposeCommands } from './commands/propose.js';
import { registerFederationCommands } from './commands/federation.js';
import { registerMountCommand } from './commands/mount.js';
import { registerGraphCommand } from './commands/graph.js';
import { registerHubsCommand } from './commands/hubs.js';
import { registerSearchCommand } from './commands/search.js';
import { registerAnalyseCommand } from './commands/analyse.js';
import { registerInitCommand } from './commands/init.js';
import { registerStatusCommand } from './commands/status.js';
import { registerDiffCommand } from './commands/diff.js';
import { registerPushCommand } from './commands/push.js';
import { registerPullCommand } from './commands/pull.js';
import { registerCloneCommand } from './commands/clone.js';
import { registerRemoteCommand } from './commands/remote.js';
import { registerNamespacesCommand } from './commands/namespaces.js';
import { registerResolveCommand } from './commands/resolve.js';
import { registerSourcesCommand } from './commands/sources.js';
import { registerConfigCommand } from './commands/config.js';
import { BANNER } from './output/banner.js';

const program = new Command();

program
  .name('ikai')
  .description('Federated Knowledge Graph for AI Agents')
  .version(`${BANNER}\n  v0.1.0\n`, '-v, -V, --version', 'Show ikai version')
  .option('--json', 'Output as machine-readable JSON')
  .option('--llm', 'Output compact, title-centric format optimised for LLM context windows');

// Register all commands
registerAuthCommands(program);
registerMetaCommands(program);
registerAddCommands(program);
registerUpdateCommands(program);
registerRemoveCommands(program);
registerIngestCommand(program);
registerTraverseCommands(program);
registerLintCommand(program);
registerRenderCommands(program);
registerGrantCommands(program);
registerProposeCommands(program);
registerFederationCommands(program);
registerMountCommand(program);
registerGraphCommand(program);
registerHubsCommand(program);
registerSearchCommand(program);
registerAnalyseCommand(program);
registerInitCommand(program);
registerStatusCommand(program);
registerDiffCommand(program);
registerPushCommand(program);
registerPullCommand(program);
registerCloneCommand(program);
registerRemoteCommand(program);
registerNamespacesCommand(program);
registerResolveCommand(program);
registerSourcesCommand(program);
registerConfigCommand(program);

// ── Store initialization ─────────────────────────────────────────────────────

async function createStore(): Promise<StoreRouter | null> {
  try {
    const config = await getConfig();
    const auth = loadAuth();
    const cloud = config
      ? new CloudStore(config.supabaseUrl, config.supabaseAnonKey, auth?.access_token)
      : null;
    const local = new LocalStore();
    const router = new StoreRouter(cloud, local);
    await router.init();
    return router;
  } catch (err) {
    process.stderr.write(`[ikai] Store init failed: ${String(err)}\n`);
    return null;
  }
}

// Auto-detect .ikai-context.yaml and set readonly namespaces
const context = loadContextFile();
if (context) {
  process.env['IKAI_READONLY_NAMESPACES'] = context.readonly_namespaces.join(',');
  process.env['IKAI_MOUNTED_NAMESPACES'] = context.mount_namespaces.join(',');
}

// Set store on program for commands to use
program.hook('preAction', async (_thisCommand, actionCommand) => {
  // Skip store init for auth and meta commands
  const commandName = actionCommand.name();
  if (['login', 'logout', 'status', 'version', 'help', 'set', 'get', 'show'].includes(commandName)) return;

  const store = await createStore();
  if (store) {
    // Attach store to program for commands to retrieve
    (program as unknown as Record<string, unknown>)['_store'] = store;
  }
});

program.parseAsync(process.argv).catch((err: unknown) => {
  process.stderr.write(`Fatal: ${String(err)}\n`);
  process.exit(1);
});

export function getStore(prog: Command): StoreRouter | null {
  return (prog as unknown as Record<string, unknown>)['_store'] as StoreRouter | null;
}

/** Create an OutputFormatter using local opts and global program flags. */
export function createFormatter(opts: { json?: boolean; llm?: boolean }): OutputFormatter {
  const globalOpts = program.opts() as { json?: boolean; llm?: boolean };
  const isJson = opts.json ?? globalOpts.json ?? false;
  const isLlm = opts.llm ?? globalOpts.llm ?? false;
  return new OutputFormatter(isJson, isLlm);
}

export { program };
