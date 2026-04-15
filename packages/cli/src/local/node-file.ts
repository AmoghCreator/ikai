import matter from 'gray-matter';
import { readFileSync, writeFileSync, readdirSync, existsSync, statSync } from 'fs';
import { join, basename, relative } from 'path';
import { createHash } from 'crypto';
import type { NodeFile, EdgeRef, NodeType } from '../schema/types.js';

/** Frontmatter shape as stored in .md files */
interface NodeFrontmatter {
  id: string;
  type: NodeType;
  namespace: string;
  authority: string;
  sources?: string[];
  edges?: EdgeRef[];
  last_confirmed_at: string;
  created_at: string;
  updated_at: string;
}

/**
 * Read a single node .md file and parse its frontmatter + body.
 */
export function readNodeFile(filePath: string): NodeFile {
  const raw = readFileSync(filePath, 'utf-8');
  const parsed = matter(raw);
  const fm = parsed.data as NodeFrontmatter;

  // Extract title from first H1 in body, or fall back to filename
  const titleMatch = parsed.content.match(/^#\s+(.+)$/m);
  const title = titleMatch?.[1]?.trim() ?? slugToTitle(basename(filePath, '.md'));

  return {
    id: fm.id,
    type: fm.type,
    namespace: fm.namespace,
    authority: fm.authority,
    sources: fm.sources ?? [],
    edges: fm.edges ?? [],
    last_confirmed_at: fm.last_confirmed_at,
    created_at: fm.created_at,
    updated_at: fm.updated_at,
    title,
    body: parsed.content,
    filePath,
  };
}

/**
 * Write a node to a .md file with YAML frontmatter + markdown body.
 */
export function writeNodeFile(filePath: string, node: NodeFile): void {
  const fm: Record<string, unknown> = {
    id: node.id,
    type: node.type,
    namespace: node.namespace,
    authority: node.authority,
    last_confirmed_at: node.last_confirmed_at,
    created_at: node.created_at,
    updated_at: node.updated_at,
  };
  if (node.sources && node.sources.length > 0) fm['sources'] = node.sources;
  if (node.edges && node.edges.length > 0) fm['edges'] = node.edges;

  const content = matter.stringify(node.body, fm);
  writeFileSync(filePath, content, 'utf-8');
}

/**
 * List all .md files in a nodes/ directory (recursive). Returns absolute paths.
 */
export function listNodeFiles(nodesDir: string): string[] {
  if (!existsSync(nodesDir)) return [];
  const results: string[] = [];
  const entries = readdirSync(nodesDir);
  for (const entry of entries) {
    const full = join(nodesDir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      results.push(...listNodeFiles(full));
    } else if (entry.endsWith('.md')) {
      results.push(full);
    }
  }
  return results.sort();
}

/**
 * Read all node files in a nodes/ directory.
 */
export function readAllNodeFiles(nodesDir: string): NodeFile[] {
  return listNodeFiles(nodesDir).map(readNodeFile);
}

/**
 * Compute a SHA-256 content hash for a file (used for change detection).
 */
export function computeContentHash(filePath: string): string {
  const content = readFileSync(filePath, 'utf-8');
  const hash = createHash('sha256').update(content).digest('hex');
  return `sha256:${hash}`;
}

/**
 * Convert a title to a URL-safe slug for use as a filename.
 * Lowercase, non-alphanumeric → hyphens, max 80 chars.
 */
export function titleToSlug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/**
 * Best-effort reverse: slug back to a readable title.
 */
function slugToTitle(slug: string): string {
  return slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Generate a unique filename for a node, handling slug collisions.
 * Returns the filename (not full path).
 */
export function resolveNodeFilename(title: string, nodesDir: string, excludeFile?: string): string {
  const base = titleToSlug(title);
  if (!base) return 'untitled.md';

  const existing = existsSync(nodesDir)
    ? new Set(readdirSync(nodesDir).filter((f) => f.endsWith('.md')))
    : new Set<string>();

  // Exclude the file being renamed (if applicable)
  if (excludeFile) existing.delete(basename(excludeFile));

  let candidate = `${base}.md`;
  let suffix = 1;
  while (existing.has(candidate)) {
    candidate = `${base}-${suffix}.md`;
    suffix++;
  }
  return candidate;
}

/**
 * Get the relative path of a node file from the namespace root.
 */
export function nodeRelativePath(filePath: string, namespaceRoot: string): string {
  return relative(namespaceRoot, filePath);
}
