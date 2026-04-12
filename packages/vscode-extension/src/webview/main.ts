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

// ── Source-document grouping (convex hull clouds) ──

const SOURCE_HULL_PALETTE = [
  '#0288d1', '#e65100', '#2e7d32', '#7b1fa2', '#f9a825',
  '#c2185b', '#546e7a', '#00897b', '#5c6bc0', '#ef6c00',
];

/** Compute groups: BFS from each source node through all visible edges.
 *  Every non-source node reachable from a source is included in that source's group.
 *  Nodes are only claimed by the first source that reaches them (no overlapping clouds). */
function computeSourceGroups(nodes: N[]): Map<string, { sourceTitle: string; nodeIds: Set<string> }> {
  const nodeSet = new Set(nodes.map(n => n.id));
  const nodeMap = new Map(nodes.map(n => [n.id, n]));
  const sourceNodes = nodes.filter(n => n.type === 'source');
  if (sourceNodes.length === 0) return new Map();

  // Build undirected adjacency from all visible edges
  const adj = new Map<string, Set<string>>();
  for (const n of nodes) adj.set(n.id, new Set());
  for (const e of fullData.edges) {
    if (nodeSet.has(e.from) && nodeSet.has(e.to)) {
      adj.get(e.from)!.add(e.to);
      adj.get(e.to)!.add(e.from);
    }
  }

  const groups = new Map<string, { sourceTitle: string; nodeIds: Set<string> }>();
  const claimed = new Set<string>();

  for (const src of sourceNodes) {
    if (claimed.has(src.id)) continue;
    const nodeIds = new Set<string>([src.id]);
    claimed.add(src.id);
    const queue = [src.id];
    while (queue.length) {
      const curr = queue.shift()!;
      for (const neighbor of (adj.get(curr) ?? [])) {
        if (claimed.has(neighbor)) continue;
        if (nodeMap.get(neighbor)?.type === 'source') continue; // don't absorb other sources
        claimed.add(neighbor);
        nodeIds.add(neighbor);
        queue.push(neighbor);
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
  const current = select.value;
  const namespaces = (fullData.namespaces && fullData.namespaces.length > 0)
    ? [...fullData.namespaces].sort()
    : [...new Set(nodes.map(n => n.namespace))].sort();

  select.innerHTML = '<option value="">All namespaces</option>';
  for (const ns of namespaces) {
    const opt = document.createElement('option');
    opt.value = ns;
    opt.textContent = ns;
    if (ns === current) opt.selected = true;
    select.appendChild(opt);
  }
  if (current && !namespaces.includes(current)) select.value = '';
}

function buildGraphData(data: GraphPayload) {
  const search = getSearch();
  const typeFilter = getTypeFilter();
  const nsFilter = getNamespaceFilter();

  let nodes = data.nodes;
  if (search) nodes = nodes.filter(n => n.title.toLowerCase().includes(search));
  if (typeFilter) nodes = nodes.filter(n => n.type === typeFilter);
  if (nsFilter) nodes = nodes.filter(n => n.namespace === nsFilter);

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
  `;

  document.getElementById('close-inspector')!.addEventListener('click', () => {
    setSelection(null);
    showInspector(null);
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
        const color = NODE_COLORS[node.type] ?? '#888';

        // circle
        ctx.beginPath();
        ctx.arc(x, y, NODE_R, 0, 2 * Math.PI);
        ctx.fillStyle = color;
        ctx.fill();

        // title label
        const fontSize = Math.max(11, 14 / globalScale);
        ctx.font = `500 ${fontSize}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = textColor;
        ctx.fillText(node.title, x, y + NODE_R + 2);

        // type badge below title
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
        return EDGE_COLORS[link.type] ?? (dark ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.2)');
      })
      .linkWidth((l) => ((l as L).weight ?? 0.5) * 1.5)
      .linkCanvasObjectMode(() => 'after')
      .linkCanvasObject((link, ctx, globalScale) => {
        const typedLink = link as L;
        const source = getLinkEndpointPosition(typedLink.source);
        const target = getLinkEndpointPosition(typedLink.target);
        if (!source || !target) return;

        const dx = target.x - source.x;
        const dy = target.y - source.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 40 || globalScale < 0.8) return;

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
      .cooldownTicks(80)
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
    if (linkForce) linkForce.distance(120);
    const chargeForce = (graph as any).d3Force('charge');
    if (chargeForce) chargeForce.strength(-200);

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
    .height(container.clientHeight || window.innerHeight)
    .graphData({ nodes, links });

  // invalidate hull cache on data change
  (graph as any).__hullVersion = ((graph as any).__hullVersion ?? 0) + 1;

  const sel = getSelectedNode();
  if (sel) showInspector(sel);
  saveState();
}

window.addEventListener('message', (event: MessageEvent) => {
  const msg = event.data as { type: string; payload: GraphPayload };
  if (msg.type === 'graphUpdated') {
    fullData = msg.payload;
    updateNamespaceOptions(fullData.nodes);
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
document.getElementById('namespace-filter')!.addEventListener('change', renderGraph);
document.getElementById('refresh-btn')!.addEventListener('click', () => vscode.postMessage({ type: 'requestGraph' }));
document.getElementById('fit-btn')!.addEventListener('click', () => graph?.zoomToFit(400, 40));
document.getElementById('attach-btn')!.addEventListener('click', requestAttachSelectedNode);

applyStoredState();
setSelection(selectedNodeId);
vscode.postMessage({ type: 'requestGraph' });
