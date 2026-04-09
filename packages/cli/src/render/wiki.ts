import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';
import type { Node, Edge } from '../schema/types.js';

function getWikiDir(namespace: string): string {
  const dir = join(homedir(), '.ikai-data', 'wiki', namespace.replace('/', '_'));
  mkdirSync(dir, { recursive: true });
  return dir;
}

function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 80);
}

/**
 * Wiki page renderer — T034
 * Generate markdown from a node's fields and write to ~/.ikai-data/wiki/@namespace/
 */
export async function renderWikiPage(
  node: Node,
  namespace: string,
  edges?: Edge[],
): Promise<string> {
  const dir = getWikiDir(namespace);
  const filename = `${slugify(node.title)}.md`;
  const filePath = join(dir, filename);

  const lines: string[] = [
    `# ${node.title}`,
    '',
    `**Type**: ${node.type}  `,
    `**Namespace**: ${node.namespace}  `,
    `**Confidence**: ${node.confidence.toFixed(2)}  `,
    `**Authority**: ${node.authority}  `,
    `**ID**: \`${node.id}\`  `,
    `**Last Confirmed**: ${node.last_confirmed_at}  `,
    '',
  ];

  if (node.body) {
    lines.push('## Content', '', node.body, '');
  }

  if (node.sources.length > 0) {
    lines.push('## Sources', '', ...node.sources.map((s) => `- \`${s}\``), '');
  }

  if (edges && edges.length > 0) {
    lines.push('## Connections', '');
    const outgoing = edges.filter((e) => e.from_node === node.id);
    const incoming = edges.filter((e) => e.to_node === node.id);

    if (outgoing.length > 0) {
      lines.push('### Outgoing', '');
      for (const e of outgoing) {
        lines.push(`- **${e.type}** → \`${e.to_node}\` (weight: ${e.weight})`);
      }
      lines.push('');
    }
    if (incoming.length > 0) {
      lines.push('### Incoming', '');
      for (const e of incoming) {
        lines.push(`- **${e.type}** ← \`${e.from_node}\` (weight: ${e.weight})`);
      }
      lines.push('');
    }
  }

  writeFileSync(filePath, lines.join('\n'), 'utf-8');
  return filePath;
}

export function getWikiPagePath(namespace: string, title: string): string {
  const dir = getWikiDir(namespace);
  return join(dir, `${slugify(title)}.md`);
}
