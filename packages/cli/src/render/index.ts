import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';
import type { Node } from '../schema/types.js';
import { slugify, firstSentence } from './wiki.js';

function getWikiBaseDir(outputDir?: string): string {
  const base = outputDir ?? join(homedir(), '.ikai-data', 'wiki');
  mkdirSync(base, { recursive: true });
  return base;
}

/**
 * index.md maintenance — T036
 * Regenerate content-oriented catalog grouped by namespace then type.
 * Each entry shows: linked title, one-line summary, short ID, type badge.
 * outputDir: project wiki/ dir (local-first) or ~/.ikai-data/wiki/ (cloud).
 */
export async function regenerateIndex(
  nodesByNamespace: Map<string, Node[]>,
  outputDir?: string,
): Promise<string> {
  const base = getWikiBaseDir(outputDir);
  const indexPath = join(base, 'index.md');

  const lines: string[] = [
    '# Knowledge Graph Index',
    '',
    `*Generated: ${new Date().toISOString()}*`,
    '',
  ];

  for (const [namespace, nodes] of nodesByNamespace) {
    const conceptLike = nodes.filter((n) => ['concept', 'claim', 'entity', 'synthesis', 'question'].includes(n.type));
    const sections = nodes.filter((n) => n.type === 'section');
    const sources = nodes.filter((n) => n.type === 'source');

    lines.push(
      `## ${namespace}`,
      '',
      `${nodes.length} nodes · ${conceptLike.length} knowledge · ${sections.length} sections · ${sources.length} sources`,
      '',
    );

    // Knowledge nodes first (most useful for query)
    if (conceptLike.length > 0) {
      lines.push('### Knowledge nodes', '');
      // Sort: concepts, then claims, then entities, then synthesis, then questions
      const order = ['concept', 'claim', 'entity', 'synthesis', 'question'];
      const sorted = [...conceptLike].sort(
        (a, b) => order.indexOf(a.type) - order.indexOf(b.type),
      );
      for (const node of sorted) {
        const slug = slugify(node.title);
        const summary = node.body ? firstSentence(node.body) : '';
        const badge = `\`${node.type}\``;
        lines.push(`- [${node.title}](${slug}.md) ${badge} \`${node.id.slice(0, 8)}\` — ${summary}`);
      }
      lines.push('');
    }

    // Source documents (useful for ingest provenance)
    if (sources.length > 0) {
      lines.push('### Source documents', '');
      for (const node of sources) {
        const slug = slugify(node.title);
        lines.push(`- [${node.title}](${slug}.md) \`${node.id.slice(0, 8)}\``);
      }
      lines.push('');
    }

    // Sections — collapsed by default, useful for drill-down
    if (sections.length > 0) {
      lines.push('### Sections', '');
      for (const node of sections) {
        const slug = slugify(node.title);
        lines.push(`- [${node.title}](${slug}.md) \`${node.id.slice(0, 8)}\``);
      }
      lines.push('');
    }
  }

  writeFileSync(indexPath, lines.join('\n'), 'utf-8');
  return indexPath;
}
