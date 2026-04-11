import type { Node, Edge } from '../schema/types.js';

export interface GraphDiffResult {
  toCreate: Array<{ title: string; type: Node['type']; body?: string | null; section_index?: number; heading_level?: number; parent_section_title?: string }>;
  toUpdate: Array<{ existingId: string; title: string; body?: string | null }>;
  toSkip: Array<{ existingId: string; title: string; reason: string }>;
}

export interface EdgeDiffResult {
  added: Edge[];
  updated: Edge[];
  removed: Edge[];
}

/**
 * Graph diff utility — T031 / T080 (canonical shared implementation)
 *
 * Ingest mode: given proposed node/edge set and current graph state,
 * return { toCreate, toUpdate, toSkip }.
 *
 * Federation snapshot mode: given two snapshots, return { added, updated, removed }.
 */
export function computeNodeDiff(
  proposedNodes: Array<{ title: string; type: Node['type']; body?: string | null; section_index?: number; heading_level?: number; parent_section_title?: string }>,
  existingNodes: Node[],
  existingByTitle: Map<string, Node>,
  sourceId?: string,
): GraphDiffResult {
  // For section nodes, build a source-scoped lookup: "<sourceId>:<title>" → Node.
  // This prevents generic headings ("Introduction", "Conclusion") from colliding across sources.
  const existingBySourceTitle = new Map<string, Node>();
  if (sourceId) {
    for (const node of existingNodes) {
      if (node.type === 'section' && node.sources.includes(sourceId)) {
        existingBySourceTitle.set(node.title.toLowerCase().trim(), node);
      }
    }
  }
  const toCreate: GraphDiffResult['toCreate'] = [];
  const toUpdate: GraphDiffResult['toUpdate'] = [];
  const toSkip: GraphDiffResult['toSkip'] = [];

  for (const proposed of proposedNodes) {
    // Section nodes use source-scoped matching; all other types use global title matching.
    const lookup = proposed.type === 'section' && sourceId
      ? existingBySourceTitle
      : existingByTitle;
    const existing = lookup.get(proposed.title.toLowerCase().trim());
    if (!existing) {
      toCreate.push(proposed);
    } else if (existing.body !== proposed.body) {
      toUpdate.push({
        existingId: existing.id,
        title: proposed.title,
        body: proposed.body ?? null,
      });
    } else {
      toSkip.push({
        existingId: existing.id,
        title: proposed.title,
        reason: 'identical content',
      });
    }
  }

  return { toCreate, toUpdate, toSkip };
}

/**
 * Federation snapshot diff — compare two namespace snapshots.
 */
export function computeSnapshotDiff(
  previous: { nodes: Node[]; edges: Edge[] },
  current: { nodes: Node[]; edges: Edge[] },
): { nodes: { added: Node[]; updated: Node[]; removed: Node[] }; edges: { added: Edge[]; updated: Edge[]; removed: Edge[] } } {
  const prevNodeMap = new Map(previous.nodes.map((n) => [n.id, n]));
  const currNodeMap = new Map(current.nodes.map((n) => [n.id, n]));

  const addedNodes: Node[] = [];
  const updatedNodes: Node[] = [];
  const removedNodes: Node[] = [];

  for (const [id, node] of currNodeMap) {
    if (!prevNodeMap.has(id)) {
      addedNodes.push(node);
    } else if (prevNodeMap.get(id)!.updated_at !== node.updated_at) {
      updatedNodes.push(node);
    }
  }
  for (const [id, node] of prevNodeMap) {
    if (!currNodeMap.has(id)) removedNodes.push(node);
  }

  const prevEdgeMap = new Map(previous.edges.map((e) => [e.id, e]));
  const currEdgeMap = new Map(current.edges.map((e) => [e.id, e]));

  const addedEdges: Edge[] = [];
  const updatedEdges: Edge[] = [];
  const removedEdges: Edge[] = [];

  for (const [id, edge] of currEdgeMap) {
    if (!prevEdgeMap.has(id)) addedEdges.push(edge);
    else if (prevEdgeMap.get(id)!.weight !== edge.weight) updatedEdges.push(edge);
  }
  for (const [id, edge] of prevEdgeMap) {
    if (!currEdgeMap.has(id)) removedEdges.push(edge);
  }

  return {
    nodes: { added: addedNodes, updated: updatedNodes, removed: removedNodes },
    edges: { added: addedEdges, updated: updatedEdges, removed: removedEdges },
  };
}
