import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';
import type { Node } from '../schema/types.js';

function getWikiDir(namespace?: string): string {
  const base = join(homedir(), '.ikai-data', 'wiki');
  if (namespace) {
    const dir = join(base, namespace.replace('/', '_'));
    mkdirSync(dir, { recursive: true });
    return dir;
  }
  mkdirSync(base, { recursive: true });
  return base;
}

/**
 * index.md maintenance — T036
 * Regenerate content-oriented catalog grouped by namespace.
 */
export async function regenerateIndex(
  nodesByNamespace: Map<string, Node[]>,
): Promise<string> {
  const indexPath = join(getWikiDir(), 'index.md');
  const lines: string[] = [
    '# IKAI Knowledge Graph Index',
    '',
    `*Generated: ${new Date().toISOString()}*`,
    '',
  ];

  for (const [namespace, nodes] of nodesByNamespace) {
    lines.push(`## ${namespace}`, '');
    // Group by type
    const byType = new Map<string, Node[]>();
    for (const node of nodes) {
      if (!byType.has(node.type)) byType.set(node.type, []);
      byType.get(node.type)!.push(node);
    }
    for (const [type, typeNodes] of byType) {
      lines.push(`### ${type}`, '');
      for (const node of typeNodes) {
        lines.push(`- [${node.title}](./${namespace.replace('/', '_')}/${nodeSlug(node.title)}.md) \`${node.id.slice(0, 8)}\``);
      }
      lines.push('');
    }
  }

  writeFileSync(indexPath, lines.join('\n'), 'utf-8');
  return indexPath;
}

function nodeSlug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 80);
}
