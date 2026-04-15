import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';
import type { Node, Edge } from '../schema/types.js';

function getWikiDir(namespace: string, outputDir?: string): string {
  const dir = outputDir ?? join(homedir(), '.ikai-data', 'wiki', namespace.replace('/', '_'));
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 80);
}

/** Format an edge endpoint as a wiki-link if title is known, otherwise a bare ID reference. */
function wikiLink(id: string, idToTitle?: Map<string, string>): string {
  const title = idToTitle?.get(id);
  return title ? `[[${title}]]` : `\`${id.slice(0, 8)}\``;
}

/** First sentence of a string, max 120 chars. */
export function firstSentence(text: string): string {
  const clean = text.replace(/^#+\s+\S[^\n]*\n+/, '').trim(); // strip leading heading
  const end = clean.search(/[.!?](\s|$)/);
  const sentence = end >= 0 ? clean.slice(0, end + 1) : clean;
  return sentence.length > 120 ? sentence.slice(0, 117) + '…' : sentence;
}

/**
 * Wiki page renderer — T034
 * Renders a knowledge-graph node as a browsable Markdown page.
 * - YAML frontmatter carries metadata (Obsidian-compatible)
 * - Connections use [[wiki-links]] resolved via idToTitle map
 * - outputDir: write to project wiki/ dir (local-first) or ~/.ikai-data/wiki/ (cloud)
 */
export async function renderWikiPage(
  node: Node,
  namespace: string,
  edges?: Edge[],
  idToTitle?: Map<string, string>,
  outputDir?: string,
): Promise<string> {
  const dir = getWikiDir(namespace, outputDir);
  const filename = `${slugify(node.title)}.md`;
  const filePath = join(dir, filename);

  // YAML frontmatter — readable by Obsidian Dataview, hidden in rendered view
  const frontmatter = [
    '---',
    `id: ${node.id}`,
    `type: ${node.type}`,
    `namespace: ${node.namespace}`,
    `authority: ${node.authority}`,
    `last_confirmed: ${node.last_confirmed_at}`,
    `created: ${node.created_at}`,
    `updated: ${node.updated_at}`,
    '---',
    '',
  ];

  const lines: string[] = [...frontmatter, `# ${node.title}`, ''];

  // Body — strip the redundant H1 that ingest prepends (body starts with "# Title\n\n")
  if (node.body) {
    const bodyWithoutLeadingH1 = node.body.replace(/^#[^\n]*\n+/, '').trim();
    if (bodyWithoutLeadingH1) {
      lines.push(bodyWithoutLeadingH1, '');
    }
  }

  // Connections section with wiki-links
  if (edges && edges.length > 0) {
    const outgoing = edges.filter((e) => e.from_node === node.id);
    const incoming = edges.filter((e) => e.to_node === node.id);

    // Filter out derived_from-to-source edges from display (too noisy)
    const displayOutgoing = outgoing.filter((e) => !(e.type === 'derived_from'));
    const displayIncoming = incoming.filter((e) => !(e.type === 'derived_from'));

    if (displayOutgoing.length > 0 || displayIncoming.length > 0) {
      lines.push('---', '', '## Connections', '');

      if (displayOutgoing.length > 0) {
        for (const e of displayOutgoing) {
          lines.push(`- **${e.type}** → ${wikiLink(e.to_node, idToTitle)}`);
        }
      }

      if (displayIncoming.length > 0) {
        for (const e of displayIncoming) {
          lines.push(`- ${wikiLink(e.from_node, idToTitle)} → **${e.type}** → this`);
        }
      }

      lines.push('');
    }

    // Sources (derived_from edges) as a compact footnote
    const sourceEdges = outgoing.filter((e) => e.type === 'derived_from');
    if (sourceEdges.length > 0) {
      lines.push('*Sources: ' + sourceEdges.map((e) => wikiLink(e.to_node, idToTitle)).join(', ') + '*', '');
    }
  }

  writeFileSync(filePath, lines.join('\n'), 'utf-8');
  return filePath;
}

export function getWikiPagePath(namespace: string, title: string, outputDir?: string): string {
  const dir = getWikiDir(namespace, outputDir);
  return join(dir, `${slugify(title)}.md`);
}
