#!/usr/bin/env node
import { Command } from 'commander';
import { CloudStore } from './store/cloud.js';
import { LocalStore } from './store/local.js';
import { StoreRouter } from './store/index.js';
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

const program = new Command();

program
  .name('ikai')
  .description('Federated Knowledge Graph for AI Agents')
  .version('0.1.0')
  .option('--json', 'Output as machine-readable JSON');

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

// ── Store initialization ─────────────────────────────────────────────────────

async function createStore(): Promise<StoreRouter | null> {
  try {
    const config = await getConfig();
    const auth = loadAuth();
    const cloud = new CloudStore(config.supabaseUrl, config.supabaseAnonKey, auth?.access_token);
    const local = new LocalStore();
    const router = new StoreRouter(cloud, local);
    await router.init();
    return router;
  } catch {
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
  if (['login', 'logout', 'status', 'version', 'help'].includes(commandName)) return;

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

export { program };
