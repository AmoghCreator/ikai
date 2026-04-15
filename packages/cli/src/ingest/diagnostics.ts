import type { NodeType } from '../schema/types.js';

export interface ExtractionDiagnostic {
  code: string;
  message: string;
}

interface ExtractionInput {
  proposed_nodes: Array<{ type: NodeType; body?: string | null }>;
  proposed_edges: Array<{ type: string; to_id?: string }>;
}

/**
 * Advisory quality checks on an extraction JSON before ingest.
 * Never throws or blocks — returns warnings the caller may surface.
 */
export function diagnoseExtraction(extraction: ExtractionInput): ExtractionDiagnostic[] {
  const diagnostics: ExtractionDiagnostic[] = [];
  const { proposed_nodes: nodes, proposed_edges: edges } = extraction;

  if (nodes.length === 0) return diagnostics;

  // TYPE_MONOCULTURE: >80% of nodes share the same type
  const typeCounts = new Map<string, number>();
  for (const n of nodes) {
    typeCounts.set(n.type, (typeCounts.get(n.type) ?? 0) + 1);
  }
  for (const [type, count] of typeCounts) {
    const pct = count / nodes.length;
    if (pct > 0.8) {
      diagnostics.push({
        code: 'TYPE_MONOCULTURE',
        message:
          `${count}/${nodes.length} nodes (${Math.round(pct * 100)}%) are type '${type}'. ` +
          `Use concept, claim, and entity nodes for key ideas — section nodes are structural scaffolding, not knowledge.`,
      });
    }
  }

  // SPARSE_EDGES: fewer than 0.8 edges per node (excluding auto-created ones)
  const edgeRatio = nodes.length > 0 ? edges.length / nodes.length : 0;
  if (edgeRatio < 0.8 && nodes.length >= 3) {
    diagnostics.push({
      code: 'SPARSE_EDGES',
      message:
        `${edges.length} edges for ${nodes.length} nodes (${edgeRatio.toFixed(2)} ratio). ` +
        `Structural (parent→child) and concept-level edges may be missing. ` +
        `Note: the CLI auto-creates derived_from and extends/defines edges separately.`,
    });
  }

  // VERBOSE_BODIES: mean body word count > 400 for concept/claim/entity nodes
  const knowledgeNodes = nodes.filter((n) =>
    ['concept', 'claim', 'entity', 'synthesis'].includes(n.type),
  );
  if (knowledgeNodes.length > 0) {
    const wordCounts = knowledgeNodes.map((n) =>
      n.body ? n.body.split(/\s+/).filter(Boolean).length : 0,
    );
    const mean = wordCounts.reduce((a, b) => a + b, 0) / wordCounts.length;
    if (mean > 400) {
      diagnostics.push({
        code: 'VERBOSE_BODIES',
        message:
          `Average body length for knowledge nodes is ${Math.round(mean)} words. ` +
          `Concept/claim/entity bodies should be distilled summaries (≤200 words) — not copied text. ` +
          `Section nodes can be verbatim, but concept/claim/entity nodes should synthesize.`,
      });
    }
  }

  // NARROW_EDGE_VOCAB: fewer than 3 distinct edge types used
  const edgeTypes = new Set(edges.map((e) => e.type));
  if (edges.length >= 3 && edgeTypes.size < 3) {
    diagnostics.push({
      code: 'NARROW_EDGE_VOCAB',
      message:
        `Only ${edgeTypes.size} distinct edge type(s) used (${[...edgeTypes].join(', ')}). ` +
        `Richer semantics come from using defines, derived_from, extends, contradicts — not just supports/mentions.`,
    });
  }

  // NO_CROSS_GRAPH: zero edges reference existing nodes via to_id
  const hasCrossGraph = edges.some((e) => typeof e.to_id === 'string' && e.to_id.length > 0);
  if (!hasCrossGraph && nodes.length >= 5) {
    diagnostics.push({
      code: 'NO_CROSS_GRAPH',
      message:
        `No cross-graph edges found (no edges use to_id). ` +
        `Run 'ikai search' for key concepts to connect this source to existing knowledge — ` +
        `without cross-graph edges, this source becomes an isolated island.`,
    });
  }

  return diagnostics;
}
