/// <reference lib="dom" />
import ForceGraph, { type NodeObject, type LinkObject } from 'force-graph';
type ForceGraphInstance = InstanceType<typeof ForceGraph>;
type N = NodeDatum & NodeObject;
type L = { source: string; target: string; type: string; weight: number } & LinkObject<N>;

interface NodeDatum {
  id: string;
  title: string;
  type: string;
  namespace: string;
  body?: string;
  file?: string;
}

interface EdgeDatum {
  id: string;
  from: string;
  to: string;
  type: string;
  weight: number;
}

interface GraphPayload {
  nodes: NodeDatum[];
  edges: EdgeDatum[];
  namespaces?: string[];
  currentNamespace?: string;
  /** True when this is the fast partial load (current namespace only). */
  partial?: boolean;
}

interface PersistedState {
  search?: string;
  typeFilter?: string;
  namespaceFilter?: string;
  selectedNodeId?: string | null;
}

declare function acquireVsCodeApi(): {
  postMessage: (msg: unknown) => void;
  getState: () => unknown;
  setState: (s: unknown) => void;
};

const vscode = acquireVsCodeApi();

const NODE_COLORS: Record<string, string> = {
  concept: '#0288d1',
  claim: '#e65100',
  entity: '#2e7d32',
  source: '#7b1fa2',
  synthesis: '#f9a825',
  question: '#c2185b',
  section: '#546e7a',
};

const EDGE_COLORS: Record<string, string> = {
  contradicts: '#e53935',
  supports: '#43a047',
  defines: '#1e88e5',
  extends: '#8e24aa',
  derived_from: '#fb8c00',
  mentions: '#78909c',
  proposes_change_to: '#d81b60',
};

let fullData: GraphPayload = { nodes: [], edges: [] };
let graph: ForceGraphInstance | null = null;
let selectedNodeId: string | null = null;
/** Node IDs matching the current search query. null = no search active. */
let searchMatchIds: Set<string> | null = null;
/** True once the user has explicitly changed the namespace dropdown in this session. */
let namespaceFilterTouched = false;
/** Cached namespace list key to avoid rebuilding the dropdown when unchanged. */
let lastNamespaceKey = '';
/** Fingerprint of the last node/link set pushed to force-graph, to avoid resetting the simulation. */
let lastGraphDataKey = '';

// ── Traversal highlight state ──
interface HighlightState {
  visitedNodeIds: Set<string>;
  citedNodeIds: Set<string>;
  /** "fromId->toId" keys for highlighted path edges */
  pathEdgeKeys: Set<string>;
}

let highlightState: HighlightState = {
  visitedNodeIds: new Set(),
  citedNodeIds: new Set(),
  pathEdgeKeys: new Set(),
};

function hasActiveHighlight(): boolean {
  return highlightState.visitedNodeIds.size > 0 || highlightState.citedNodeIds.size > 0;
}

/**
 * Resolve a node identifier to a full UUID.
 * Accepts either a full UUID (returned by `ikai traverse` without --llm) or
 * an 8-char short ID (returned by `ikai traverse --llm` after compactForLlm
 * strips hyphens and slices to 8 chars). Without this, highlight IDs from
 * --llm mode never match the full UUIDs stored in fullData.nodes.
 */
function resolveFullId(id: string): string {
  if (!id) return id;
  // Already a full UUID — return as-is.
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return id;
  // Short ID: find the first node whose UUID (hyphens stripped) starts with id.
  const lower = id.toLowerCase();
  const match = fullData.nodes.find(n => n.id.replace(/-/g, '').startsWith(lower));
  return match ? match.id : id;
}

function clearHighlight(): void {
  highlightState = { visitedNodeIds: new Set(), citedNodeIds: new Set(), pathEdgeKeys: new Set() };
  const btn = document.getElementById('clear-hl-btn') as HTMLButtonElement | null;
  if (btn) btn.disabled = true;
  renderGraph();
}

// ── Source-document grouping (convex hull clouds) ──

const SOURCE_HULL_PALETTE = [
  '#0288d1', '#e65100', '#2e7d32', '#7b1fa2', '#f9a825',
  '#c2185b', '#546e7a', '#00897b', '#5c6bc0', '#ef6c00',
];

/** Compute groups: BFS from each source node through derived_from edges only.
 *  A node belongs to a source's cloud if it has a derived_from edge pointing to that source.
 *  BFS follows derived_from chains: node→source (direct) and section hierarchy (extends/defines)
 *  to group sections under their source. Nodes can appear in multiple clouds if they
 *  have derived_from edges to multiple sources (e.g. shared concepts). */
function computeSourceGroups(nodes: N[]): Map<string, { sourceTitle: string; nodeIds: Set<string> }> {
  const nodeSet = new Set(nodes.map(n => n.id));
  const sourceNodes = nodes.filter(n => n.type === 'source');
  if (sourceNodes.length === 0) return new Map();

  // Build adjacency using only derived_from edges (from→to means "from" is derived from "to")
  // Also include extends/defines for section hierarchy grouping
  const derivedFrom = new Map<string, Set<string>>(); // nodeId → set of source-like targets
  const sectionAdj = new Map<string, Set<string>>();   // undirected adjacency for extends/defines
  for (const n of nodes) {
    derivedFrom.set(n.id, new Set());
    sectionAdj.set(n.id, new Set());
  }
  for (const e of fullData.edges) {
    if (!nodeSet.has(e.from) || !nodeSet.has(e.to)) continue;
    if (e.type === 'derived_from') {
      derivedFrom.get(e.from)!.add(e.to);
    } else if (e.type === 'extends' || e.type === 'defines') {
      sectionAdj.get(e.from)!.add(e.to);
      sectionAdj.get(e.to)!.add(e.from);
    }
  }

  const groups = new Map<string, { sourceTitle: string; nodeIds: Set<string> }>();

  for (const src of sourceNodes) {
    const nodeIds = new Set<string>([src.id]);

    // Find all nodes that are derived_from this source (directly)
    for (const [nodeId, targets] of derivedFrom) {
      if (targets.has(src.id)) {
        nodeIds.add(nodeId);
      }
    }

    // BFS through section hierarchy (extends/defines) from already-claimed nodes
    // to pull in related sections that belong to this source's document
    const queue = [...nodeIds];
    const visited = new Set(nodeIds);
    while (queue.length) {
      const curr = queue.shift()!;
      for (const neighbor of (sectionAdj.get(curr) ?? [])) {
        if (visited.has(neighbor)) continue;
        // Only follow into the neighbor if it also derives from this source
        // or has no other source derivation (orphan section)
        const neighborSources = derivedFrom.get(neighbor) ?? new Set();
        if (neighborSources.has(src.id) || neighborSources.size === 0) {
          visited.add(neighbor);
          nodeIds.add(neighbor);
          queue.push(neighbor);
        }
      }
    }

    groups.set(src.id, { sourceTitle: src.title, nodeIds });
  }

  return groups;
}

/** Convex hull via gift-wrapping */
function convexHull(points: { x: number; y: number }[]): { x: number; y: number }[] {
  if (points.length < 3) return points;
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const lower: { x: number; y: number }[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: { x: number; y: number }[] = [];
  for (const p of sorted.reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/** Draw a smooth blob path around hull points.
 *  Each hull vertex is pushed outward from the centroid by `pad`,
 *  then a quadratic-bezier chain through the midpoints produces a smooth envelope
 *  that never collapses regardless of node arrangement. */
function drawHullCloud(ctx: CanvasRenderingContext2D, hull: { x: number; y: number }[], pad: number): void {
  const cx = hull.reduce((s, p) => s + p.x, 0) / hull.length;
  const cy = hull.reduce((s, p) => s + p.y, 0) / hull.length;

  if (hull.length === 1) {
    ctx.beginPath();
    ctx.arc(hull[0].x, hull[0].y, pad, 0, Math.PI * 2);
    return;
  }

  // Expand each vertex outward from the centroid
  const expanded = hull.map(p => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const d = Math.hypot(dx, dy);
    if (d < 0.001) return { x: p.x, y: p.y - pad };
    return { x: p.x + (dx / d) * pad, y: p.y + (dy / d) * pad };
  });

  if (expanded.length === 2) {
    const [a, b] = expanded;
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    ctx.beginPath();
    ctx.arc(a.x, a.y, pad, angle + Math.PI / 2, angle - Math.PI / 2);
    ctx.arc(b.x, b.y, pad, angle - Math.PI / 2, angle + Math.PI / 2);
    ctx.closePath();
    return;
  }

  // Smooth closed curve: midpoints are on-curve, expanded vertices are control points
  const n = expanded.length;
  const mid = (i: number, j: number) => ({
    x: (expanded[i % n].x + expanded[j % n].x) / 2,
    y: (expanded[i % n].y + expanded[j % n].y) / 2,
  });

  const start = mid(n - 1, 0);
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  for (let i = 0; i < n; i++) {
    const cp = expanded[i];
    const m = mid(i, i + 1);
    ctx.quadraticCurveTo(cp.x, cp.y, m.x, m.y);
  }
  ctx.closePath();
}

function isDarkTheme(): boolean {
  const bg = getComputedStyle(document.body).backgroundColor;
  const m = bg.match(/\d+/g);
  if (!m) return true;
  const lum = (Number(m[0]) * 299 + Number(m[1]) * 587 + Number(m[2]) * 114) / 1000;
  return lum < 128;
}

function getLinkEndpointPosition(endpoint: string | number | N): { x: number; y: number } | null {
  if (typeof endpoint === 'object' && endpoint !== null) {
    const x = typeof endpoint.x === 'number' ? endpoint.x : null;
    const y = typeof endpoint.y === 'number' ? endpoint.y : null;
    if (x !== null && y !== null) return { x, y };
  }
  return null;
}

function getPersistedState(): PersistedState {
  return (vscode.getState() as PersistedState | null) ?? {};
}

function saveState(): void {
  vscode.setState({
    search: getSearch(),
    typeFilter: getTypeFilter(),
    namespaceFilter: getNamespaceFilter(),
    selectedNodeId,
  } satisfies PersistedState);
}

function showLoadingOverlay(status: string | null, background = false): void {
  const overlay = document.getElementById('loading-overlay') as HTMLElement;
  const text = document.getElementById('loading-status') as HTMLElement;
  const bgEl = document.getElementById('bg-loading') as HTMLElement;
  const bgText = document.getElementById('bg-loading-text') as HTMLElement;

  if (status === null) {
    overlay.classList.remove('visible');
    bgEl.classList.remove('visible');
  } else if (background) {
    // Keep graph interactive — only show mini toolbar indicator
    overlay.classList.remove('visible');
    bgText.textContent = status;
    bgEl.classList.add('visible');
  } else {
    text.textContent = status;
    overlay.classList.add('visible');
    bgEl.classList.remove('visible');
  }
}

function getContainer(): HTMLElement {
  return document.getElementById('graph-container') as HTMLElement;
}

function getSearch(): string {
  return (document.getElementById('search') as HTMLInputElement).value.toLowerCase();
}

function getTypeFilter(): string {
  return (document.getElementById('type-filter') as HTMLSelectElement).value;
}

function getNamespaceFilter(): string {
  return (document.getElementById('namespace-filter') as HTMLSelectElement).value;
}

function setSelection(nodeId: string | null): void {
  selectedNodeId = nodeId;
  const attachButton = document.getElementById('attach-btn') as HTMLButtonElement;
  attachButton.disabled = !nodeId;
  const inspector = document.getElementById('inspector') as HTMLElement;
  inspector.classList.toggle('open', !!nodeId);
  saveState();
}

function getSelectedNode(): NodeDatum | null {
  if (!selectedNodeId) return null;
  return fullData.nodes.find((node) => node.id === selectedNodeId) ?? null;
}

function updateNamespaceOptions(nodes: NodeDatum[]): void {
  const select = document.getElementById('namespace-filter') as HTMLSelectElement;

  const namespaces = (fullData.namespaces && fullData.namespaces.length > 0)
    ? [...fullData.namespaces].sort()
    : [...new Set(nodes.map(n => n.namespace))].sort();

  // If the namespace list hasn't changed, don't rebuild the dropdown —
  // rebuilding innerHTML destroys the open dropdown and resets selection.
  const key = namespaces.join('\0');
  if (key === lastNamespaceKey) return;
  lastNamespaceKey = key;

  // If the user hasn't explicitly touched the namespace dropdown this session,
  // default to the current workspace namespace (even if persisted state says "").
  const current = select.value;
  const defaultNs = namespaceFilterTouched ? current : (fullData.currentNamespace ?? current);

  select.innerHTML = '<option value="">All namespaces</option>';
  for (const ns of namespaces) {
    const opt = document.createElement('option');
    opt.value = ns;
    opt.textContent = ns;
    if (ns === defaultNs) opt.selected = true;
    select.appendChild(opt);
  }
  if (defaultNs && !namespaces.includes(defaultNs)) select.value = '';
}

function buildGraphData(data: GraphPayload) {
  const search = getSearch();
  const typeFilter = getTypeFilter();
  const nsFilter = getNamespaceFilter();

  let nodes = data.nodes;
  if (typeFilter) nodes = nodes.filter(n => n.type === typeFilter);
  if (nsFilter) nodes = nodes.filter(n => n.namespace === nsFilter);

  // Search dims non-matching nodes instead of removing them.
  if (search) {
    searchMatchIds = new Set(nodes.filter(n => n.title.toLowerCase().includes(search)).map(n => n.id));
  } else {
    searchMatchIds = null;
  }

  const nodeIds = new Set(nodes.map(n => n.id));
  const links = data.edges
    .filter(e => nodeIds.has(e.from) && nodeIds.has(e.to))
    .map(e => ({ source: e.from, target: e.to, type: e.type, weight: e.weight }));

  return { nodes: nodes.map(n => ({ ...n })), links };
}

function updateStats(nodes: NodeDatum[], links: L[]): void {
  (document.getElementById('visible-nodes') as HTMLElement).textContent = String(nodes.length);
  (document.getElementById('visible-edges') as HTMLElement).textContent = String(links.length);
}

function updateEmptyState(isVisible: boolean): void {
  const el = document.getElementById('empty-state') as HTMLElement;
  el.classList.toggle('visible', isVisible);
}

function showInspector(node: NodeDatum | null): void {
  const el = document.getElementById('inspector-body') as HTMLElement;
  if (!node) { el.innerHTML = ''; return; }

  const edges = fullData.edges.filter(e => e.from === node.id || e.to === node.id);
  const body = node.body?.trim() || '(no body)';

  el.innerHTML = `
    <button class="close-btn" id="close-inspector">&times;</button>
    <div class="node-title">${node.title}</div>
    <span class="badge" style="background:${NODE_COLORS[node.type] ?? '#888'}33;color:${NODE_COLORS[node.type] ?? '#888'}">${node.type}</span>
    <div class="field-label">Namespace</div>
    <div class="meta">${node.namespace}</div>
    <div class="field-label">Body</div>
    <div class="body-text">${body}</div>
    <div class="field-label">Edges</div>
    <div class="meta">${edges.length} connection${edges.length === 1 ? '' : 's'}</div>
    <div class="field-label">ID</div>
    <div class="mono">${node.id}</div>
    <div class="inspector-actions">
      <button id="open-file-btn" title="${node.file || 'Open node file'}">Open file</button>
    </div>
  `;

  document.getElementById('close-inspector')!.addEventListener('click', () => {
    setSelection(null);
    showInspector(null);
  });

  document.getElementById('open-file-btn')!.addEventListener('click', () => {
    vscode.postMessage({
      type: 'openNodeFile',
      payload: { nodeId: node.id, title: node.title, namespace: node.namespace, file: node.file },
    });
  });
}

function syncSelectionWithVisibleNodes(nodes: NodeDatum[]): void {
  if (!selectedNodeId) return;
  if (!nodes.some(n => n.id === selectedNodeId)) {
    setSelection(null);
    showInspector(null);
  }
}

function applyStoredState(): void {
  const state = getPersistedState();
  if (state.search) (document.getElementById('search') as HTMLInputElement).value = state.search;
  if (state.typeFilter) (document.getElementById('type-filter') as HTMLSelectElement).value = state.typeFilter;
  if (state.namespaceFilter) (document.getElementById('namespace-filter') as HTMLSelectElement).value = state.namespaceFilter;
  selectedNodeId = state.selectedNodeId ?? null;
}

function requestAttachSelectedNode(): void {
  const node = getSelectedNode();
  if (!node) return;
  vscode.postMessage({ type: 'attachToChat', payload: { id: node.id } });
}

function renderGraph(): void {
  const container = getContainer();
  const { nodes, links } = buildGraphData(fullData);

  syncSelectionWithVisibleNodes(nodes);
  updateStats(nodes, links as L[]);
  updateEmptyState(nodes.length === 0);

  if (!graph) {
    const dark = isDarkTheme();
    const textColor = dark ? '#e0e0e0' : '#1a1a1a';
    const labelBg = dark ? 'rgba(30,30,30,0.85)' : 'rgba(255,255,255,0.85)';
    const NODE_R = 6;

    graph = (new ForceGraph<N, L>(container) as unknown as ForceGraphInstance)
      .backgroundColor('rgba(0,0,0,0)')
      .nodeVal(() => 5)
      .nodeCanvasObject((n, ctx, globalScale) => {
        const node = n as N;
        const x = node.x ?? 0;
        const y = node.y ?? 0;
        const active = hasActiveHighlight();
        const isCited = highlightState.citedNodeIds.has(node.id);
        const isVisited = highlightState.visitedNodeIds.has(node.id);
        const traversalDimmed = active && !isCited && !isVisited;
        const searchDimmed = searchMatchIds !== null && !searchMatchIds.has(node.id);
        const dimmed = traversalDimmed || searchDimmed;
        // Use greyed color for search-dimmed nodes so matching ones pop out more.
        const color = searchDimmed ? '#808080' : (NODE_COLORS[node.type] ?? '#888');

        ctx.save();
        if (dimmed) ctx.globalAlpha = searchDimmed ? 0.25 : 0.2;

        // traversal highlight rings (drawn behind the filled circle)
        if (isCited) {
          ctx.save();
          ctx.shadowColor = '#ffd740';
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.arc(x, y, NODE_R + 5, 0, 2 * Math.PI);
          ctx.strokeStyle = '#ffd740';
          ctx.lineWidth = 2.5;
          ctx.stroke();
          ctx.restore();
        } else if (isVisited) {
          ctx.beginPath();
          ctx.arc(x, y, NODE_R + 4, 0, 2 * Math.PI);
          ctx.strokeStyle = (NODE_COLORS[node.type] ?? '#888') + '77';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        // circle
        ctx.beginPath();
        ctx.arc(x, y, NODE_R, 0, 2 * Math.PI);
        ctx.fillStyle = color;
        ctx.fill();

        // title label — only when zoomed in enough to read
        if (globalScale > 0.6) {
          const fontSize = Math.max(9, 11 / globalScale);
          ctx.font = `400 ${fontSize}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillStyle = textColor;
          ctx.fillText(node.title, x, y + NODE_R + 2);

          // type badge below title — only at higher zoom
          if (globalScale > 1.2) {
            const badgeFontSize = Math.max(8, 10 / globalScale);
            ctx.font = `${badgeFontSize}px system-ui, sans-serif`;
            const badgeY = y + NODE_R + 2 + fontSize + 2;
            const badgeW = ctx.measureText(node.type).width + 6;
            const badgeH = badgeFontSize + 4;
            ctx.fillStyle = color + '33';
            ctx.fillRect(x - badgeW / 2, badgeY - 1, badgeW, badgeH);
            ctx.fillStyle = color;
            ctx.textBaseline = 'top';
            ctx.fillText(node.type, x, badgeY);
          }
        }

        ctx.restore();
      })
      .nodePointerAreaPaint((n, color, ctx) => {
        const node = n as N;
        const x = node.x ?? 0;
        const y = node.y ?? 0;
        ctx.beginPath();
        ctx.arc(x, y, NODE_R + 4, 0, 2 * Math.PI);
        ctx.fillStyle = color;
        ctx.fill();
      })
      .linkColor((l) => {
        const link = l as L;
        const src = typeof link.source === 'object' ? (link.source as N).id : String(link.source);
        const tgt = typeof link.target === 'object' ? (link.target as N).id : String(link.target);
        if (highlightState.pathEdgeKeys.has(`${src}->${tgt}`)) return '#ffd740';
        if (hasActiveHighlight()) {
          // fade non-path edges
          const edgeBase = EDGE_COLORS[link.type] ?? (dark ? '#ffffff' : '#000000');
          return edgeBase + '28'; // ~16% opacity
        }
        if (searchMatchIds !== null) {
          const srcMatch = searchMatchIds.has(src);
          const tgtMatch = searchMatchIds.has(tgt);
          if (srcMatch && tgtMatch) return EDGE_COLORS[link.type] ?? (dark ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.2)');
          const edgeBase = EDGE_COLORS[link.type] ?? (dark ? '#ffffff' : '#000000');
          return edgeBase + (srcMatch || tgtMatch ? '40' : '18');
        }
        return EDGE_COLORS[link.type] ?? (dark ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.2)');
      })
      .linkWidth((l) => {
        const link = l as L;
        const src = typeof link.source === 'object' ? (link.source as N).id : String(link.source);
        const tgt = typeof link.target === 'object' ? (link.target as N).id : String(link.target);
        if (highlightState.pathEdgeKeys.has(`${src}->${tgt}`)) return 3;
        return (link.weight ?? 0.5) * 1.5;
      })
      .linkCanvasObjectMode(() => 'after')
      .linkCanvasObject((link, ctx, globalScale) => {
        const typedLink = link as L;
        const source = getLinkEndpointPosition(typedLink.source);
        const target = getLinkEndpointPosition(typedLink.target);
        if (!source || !target) return;

        const dx = target.x - source.x;
        const dy = target.y - source.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 40 || globalScale < 1.5) return;

        const midX = source.x + dx * 0.5;
        const midY = source.y + dy * 0.5;
        const angle = Math.atan2(dy, dx);
        const fontSize = Math.max(9, 11 / globalScale);
        const pad = 3 / globalScale;
        const edgeColor = EDGE_COLORS[typedLink.type] ?? (dark ? '#aaa' : '#555');

        ctx.save();
        ctx.translate(midX, midY);
        // flip label so it's always readable left-to-right
        const flipAngle = (angle > Math.PI / 2 || angle < -Math.PI / 2) ? angle + Math.PI : angle;
        ctx.rotate(flipAngle);

        ctx.font = `400 ${fontSize}px system-ui, sans-serif`;
        const tw = ctx.measureText(typedLink.type).width;

        // background pill
        ctx.fillStyle = labelBg;
        ctx.fillRect(-tw / 2 - pad, -fontSize / 2 - pad, tw + pad * 2, fontSize + pad * 2);

        // text
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = edgeColor;
        ctx.fillText(typedLink.type, 0, 0);
        ctx.restore();
      })
      .linkDirectionalArrowLength(4)
      .linkDirectionalArrowRelPos(1)
      .cooldownTicks(200)
      .warmupTicks(120)
      .d3AlphaDecay(0.02)
      .onNodeClick((n) => {
        const node = n as N;
        setSelection(node.id);
        showInspector(node);
      })
      .onBackgroundClick(() => {
        setSelection(null);
        showInspector(null);
      });

    // configure forces after creation (these return the force, not the graph)
    const linkForce = (graph as any).d3Force('link');
    if (linkForce) linkForce.distance(220);
    const chargeForce = (graph as any).d3Force('charge');
    if (chargeForce) chargeForce.strength(-600).distanceMin(40).distanceMax(800);
    // remove center gravity so hub graphs spread out
    (graph as any).d3Force('center', null);

    // draw source-document hull clouds behind nodes
    let cachedGroupsVersion = 0;
    let cachedGroups: Map<string, { sourceTitle: string; nodeIds: Set<string> }> | null = null;
    let groupColorMap = new Map<string, string>();

    graph.onRenderFramePost((ctx, globalScale) => {
      const gd = (graph as any).graphData() as { nodes: N[]; links: L[] };
      if (!gd.nodes.length) return;

      const currentVersion = (graph as any).__hullVersion ?? 0;
      if (!cachedGroups || cachedGroupsVersion !== currentVersion) {
        cachedGroups = computeSourceGroups(gd.nodes);
        cachedGroupsVersion = currentVersion;
        let ci = 0;
        groupColorMap = new Map();
        for (const srcId of cachedGroups.keys()) {
          groupColorMap.set(srcId, SOURCE_HULL_PALETTE[ci % SOURCE_HULL_PALETTE.length]);
          ci++;
        }
      }

      const nodeMap = new Map<string, N>();
      for (const n of gd.nodes) nodeMap.set(n.id, n);

      const hullPad = Math.max(60, 80 / globalScale);
      const labelFontSize = Math.max(11, 14 / globalScale);

      for (const [srcId, group] of cachedGroups) {
        const points: { x: number; y: number }[] = [];
        for (const nid of group.nodeIds) {
          const nd = nodeMap.get(nid);
          if (nd && typeof nd.x === 'number' && typeof nd.y === 'number') {
            points.push({ x: nd.x, y: nd.y });
          }
        }
        if (points.length < 1) continue;

        const hull = convexHull(points);
        const color = groupColorMap.get(srcId) ?? '#888';

        ctx.save();
        drawHullCloud(ctx, hull, hullPad);
        ctx.fillStyle = color + (dark ? '18' : '10');
        ctx.fill();
        ctx.strokeStyle = color + (dark ? '35' : '28');
        ctx.lineWidth = Math.max(1.5, 2 / globalScale);
        ctx.stroke();

        // source title label: centered just above the top of the cloud
        let minY = Infinity;
        let sumX = 0;
        for (const p of points) {
          if (p.y < minY) minY = p.y;
          sumX += p.x;
        }
        const centerX = sumX / points.length;
        ctx.font = `500 ${labelFontSize}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = color + (dark ? 'cc' : 'aa');
        ctx.fillText(group.sourceTitle, centerX, minY - hullPad + 6);
        ctx.restore();
      }
    });
  }

  graph
    .width(container.clientWidth || window.innerWidth)
    .height(container.clientHeight || window.innerHeight);

  // Only push new data to force-graph when the node/edge set actually changed.
  // This avoids restarting the force simulation on every poll cycle.
  const nodeKey = nodes.map(n => n.id).sort().join(',');
  const linkKey = links.map(l => `${(l as any).source}>${(l as any).target}`).sort().join(',');
  const graphDataKey = nodeKey + '|' + linkKey;
  if (graphDataKey !== lastGraphDataKey) {
    lastGraphDataKey = graphDataKey;
    graph.graphData({ nodes, links });
    // invalidate hull cache on data change
    (graph as any).__hullVersion = ((graph as any).__hullVersion ?? 0) + 1;
  }

  const sel = getSelectedNode();
  if (sel) showInspector(sel);
  saveState();
}

window.addEventListener('message', (event: MessageEvent) => {
  const msg = event.data as { type: string; payload: unknown };
  if (msg.type === 'graphLoading') {
    const p = msg.payload as { status: string; background?: boolean } | null;
    showLoadingOverlay(p ? p.status : null, p?.background ?? false);
    return;
  }
  if (msg.type === 'graphUpdated') {
    fullData = msg.payload as GraphPayload;
    // partial = current-NS fast load: hide full overlay but keep bg indicator visible
    // (fetchAllNamespaces will send background graphLoading next)
    if (!fullData.partial) showLoadingOverlay(null);
    else { document.getElementById('loading-overlay')!.classList.remove('visible'); }
    updateNamespaceOptions(fullData.nodes);
    renderGraph();
    return;
  }
  if (msg.type === 'highlightTraversal') {
    const hl = msg.payload as {
      visitedNodeIds: string[];
      citedNodeIds: string[];
      pathEdges: { from: string; to: string }[];
    };
    highlightState = {
      visitedNodeIds: new Set((hl.visitedNodeIds ?? []).map(resolveFullId)),
      citedNodeIds: new Set((hl.citedNodeIds ?? []).map(resolveFullId)),
      pathEdgeKeys: new Set((hl.pathEdges ?? []).map(e => `${resolveFullId(e.from)}->${resolveFullId(e.to)}`)),
    };
    const clearBtn = document.getElementById('clear-hl-btn') as HTMLButtonElement | null;
    if (clearBtn) clearBtn.disabled = !hasActiveHighlight();
    renderGraph();
  }
});

window.addEventListener('resize', () => {
  if (graph) {
    const c = getContainer();
    graph.width(c.clientWidth).height(c.clientHeight);
  }
});

document.getElementById('search')!.addEventListener('input', renderGraph);
document.getElementById('type-filter')!.addEventListener('change', renderGraph);
document.getElementById('namespace-filter')!.addEventListener('change', () => {
  namespaceFilterTouched = true;
  renderGraph();
});
document.getElementById('refresh-btn')!.addEventListener('click', () => vscode.postMessage({ type: 'requestGraph' }));
document.getElementById('fit-btn')!.addEventListener('click', () => graph?.zoomToFit(400, 40));
document.getElementById('attach-btn')!.addEventListener('click', requestAttachSelectedNode);
document.getElementById('clear-hl-btn')!.addEventListener('click', clearHighlight);

applyStoredState();
setSelection(selectedNodeId);
vscode.postMessage({ type: 'requestGraph' });
