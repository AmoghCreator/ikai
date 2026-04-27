import { Command } from 'commander';
import { mkdirSync, existsSync, copyFileSync, readFileSync, writeFileSync } from 'fs';
import { join, resolve, basename, dirname } from 'path';
import { fileURLToPath } from 'url';
import { OutputFormatter } from '../output/formatter.js';
import { BANNER } from '../output/banner.js';
import { resolveIdentity, isIdentityConfigured, saveIdentity, getSystemUsername } from '../auth/identity.js';
import {
  writeNamespaceConfig,
  readNamespaceConfig,
  isNamespaceDir,
} from '../local/namespace-config.js';
import { writeGraphIndex, emptyIndex } from '../local/graph-index.js';
import { registerNamespace } from '../local/namespace-registry.js';
import { readRemotesConfig } from '../local/remote-config.js';
import type { NamespaceConfig } from '../schema/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
// Templates live at src/templates/ relative to this file (or dist/templates/ in built output)
const TEMPLATES_DIR = join(__dirname, '..', 'templates');

/**
 * Copy a template file to a destination only if the destination does not exist.
 * Returns true if the file was written, false if it was skipped.
 */
function copyTemplateIfAbsent(templateRelPath: string, destPath: string): boolean {
  if (existsSync(destPath)) return false;
  const srcPath = join(TEMPLATES_DIR, templateRelPath);
  if (!existsSync(srcPath)) return false;
  mkdirSync(dirname(destPath), { recursive: true });
  copyFileSync(srcPath, destPath);
  return true;
}

/**
 * Append the <skills> XML block to an existing copilot-instructions.md that
 * doesn't yet contain one. Does nothing if the block is already present.
 */
function appendSkillsBlockIfMissing(destPath: string): boolean {
  const existing = readFileSync(destPath, 'utf-8');
  if (existing.includes('<skills>')) return false;

  const templatePath = join(TEMPLATES_DIR, 'copilot-instructions.md');
  if (!existsSync(templatePath)) return false;
  const template = readFileSync(templatePath, 'utf-8');

  const skillsStart = template.indexOf('<skills>');
  const skillsEnd = template.indexOf('</skills>');
  if (skillsStart === -1 || skillsEnd === -1) return false;

  const skillsBlock = template.slice(skillsStart, skillsEnd + '</skills>'.length);
  writeFileSync(destPath, existing.trimEnd() + '\n\n' + skillsBlock + '\n', 'utf-8');
  return true;
}

export function registerInitCommand(prog: Command): void {
  prog
    .command('init [name]')
    .description('Initialize a new namespace directory')
    .option('--json', 'Output as JSON')
    .action(async (name: string | undefined, opts: { json?: boolean }) => {
      const fmt = new OutputFormatter(opts.json ?? false);

      if (!opts.json) process.stdout.write(BANNER + '\n');

      // Determine target directory
      let targetDir: string;
      let nsName: string;

      if (!name || name === '.') {
        // Init in current directory
        targetDir = resolve(process.cwd());
        nsName = basename(targetDir);
      } else {
        targetDir = resolve(process.cwd(), name);
        nsName = name;
      }

      // Check if already initialized — re-register in case registry was wiped
      if (isNamespaceDir(targetDir)) {
        const existingConfig = readNamespaceConfig(targetDir);
        if (existingConfig) {
          registerNamespace(existingConfig.namespace, targetDir, existingConfig.remote);
          fmt.success({ namespace: existingConfig.namespace, path: targetDir, remote: existingConfig.remote, note: 'Already initialized; re-registered in namespace registry.' });
        } else {
          fmt.error('VALIDATION_ERROR', `This directory is already an ikai namespace.`);
        }
        return;
      }

      // If creating a new directory, check it doesn't exist
      if (name && name !== '.' && existsSync(targetDir)) {
        fmt.error('VALIDATION_ERROR', `Directory '${name}' already exists. Use \`ikai init .\` from inside it, or choose a different name.`);
        return;
      }

      // Auto-detect username from local identity
      let identity = resolveIdentity();

      // On first-ever init, prompt for username if not configured
      if (!isIdentityConfigured()) {
        const systemUser = getSystemUsername();
        const { createInterface } = await import('readline/promises');
        const rl = createInterface({ input: process.stdin, output: process.stdout });
        process.stdout.write('\n');
        const answer = (await rl.question(`  Username (${systemUser}): `)).trim();
        rl.close();
        const chosenName = answer || systemUser;
        identity = { username: chosenName, email: null };
        saveIdentity(identity);
        process.stdout.write(`  Identity saved to ~/.config/ikai/identity.yaml\n\n`);
      }

      const namespace = `@${identity.username}/${nsName}`;

      // Check for existing remotes
      const remotesConfig = readRemotesConfig();
      const selectedRemote = remotesConfig.default ?? null;

      // Create directory structure
      const ikaiDir = join(targetDir, '.ikai');
      const sourcesDir = join(ikaiDir, 'sources');
      const nodesDir = join(targetDir, 'nodes');

      mkdirSync(sourcesDir, { recursive: true });
      mkdirSync(nodesDir, { recursive: true });

      // Write config.yaml
      const config: NamespaceConfig = {
        namespace,
        remote: selectedRemote,
        source_of_truth: 'local',
        created_at: new Date().toISOString(),
        last_synced_at: null,
      };
      writeNamespaceConfig(targetDir, config);

      // Write empty graph.json
      writeGraphIndex(ikaiDir, emptyIndex(namespace));

      // Register in global namespace registry
      registerNamespace(namespace, targetDir, selectedRemote);

      // Scaffold .github/ with agent instructions and skill files
      const githubDir = join(targetDir, '.github');
      const skillsDir = join(githubDir, 'skills');
      const copilotInstructionsPath = join(githubDir, 'copilot-instructions.md');
      const scaffolded: string[] = [];
      const skipped: string[] = [];

      // copilot-instructions.md — copy if absent, append skills block if present but missing it
      if (!existsSync(copilotInstructionsPath)) {
        if (copyTemplateIfAbsent('copilot-instructions.md', copilotInstructionsPath)) {
          scaffolded.push('.github/copilot-instructions.md');
        }
      } else if (appendSkillsBlockIfMissing(copilotInstructionsPath)) {
        scaffolded.push('.github/copilot-instructions.md (skills block appended)');
      } else {
        skipped.push('.github/copilot-instructions.md (already has <skills> block)');
      }

      // CLAUDE.md and AGENTS.md at the project root
      for (const agentFile of ['CLAUDE.md', 'AGENTS.md']) {
        const dest = join(targetDir, agentFile);
        if (copyTemplateIfAbsent(agentFile, dest)) {
          scaffolded.push(agentFile);
        } else {
          skipped.push(`${agentFile} (already exists)`);
        }
      }

      // Skill SKILL.md files
      const operationalSkills = [
        'ikai-ingest-workflow',
        'ikai-query-workflow',
        'ikai-connect-workflow',
        'ikai-maintenance-workflow',
        'graph-traversal',
        'ingest-pipeline',
      ];
      for (const skill of operationalSkills) {
        const dest = join(skillsDir, skill, 'SKILL.md');
        const templateRel = join('skills', skill, 'SKILL.md');
        if (copyTemplateIfAbsent(templateRel, dest)) {
          scaffolded.push(`.github/skills/${skill}/SKILL.md`);
        } else {
          skipped.push(`.github/skills/${skill}/SKILL.md (already exists)`);
        }
      }

      fmt.success({
        namespace,
        path: targetDir,
        remote: selectedRemote,
        created: [
          '.ikai/config.yaml',
          '.ikai/graph.json',
          '.ikai/sources/',
          'nodes/',
        ],
        agent_files_created: scaffolded,
        agent_files_skipped: skipped,
      });
    });
}
