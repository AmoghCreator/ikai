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

/** Compute groups: each source node → set of node ids derived from it (+ itself).
 *  Fallback: if no source nodes / derived_from edges, use connected components
 *  via extends edges to infer document clusters. */
function computeSourceGroups(nodes: N[]): Map<string, { sourceTitle: string; nodeIds: Set<string> }> {
  const nodeSet = new Set(nodes.map(n => n.id));
  const nodeMap = new Map(nodes.map(n => [n.id, n]));

  // Strategy 1: source nodes + derived_from edges
  const sourceNodes = nodes.filter(n => n.type === 'source');
  if (sourceNodes.length > 0) {
    const groups = new Map<string, { sourceTitle: string; nodeIds: Set<string> }>();
    for (const src of sourceNodes) {
      groups.set(src.id, { sourceTitle: src.title, nodeIds: new Set([src.id]) });
    }
    for (const e of fullData.edges) {
      if (e.type === 'derived_from' && groups.has(e.to) && nodeSet.has(e.from)) {
        groups.get(e.to)!.nodeIds.add(e.from);
      }
    }
    for (const [k, v] of groups) {
      if (v.nodeIds.size < 2) groups.delete(k);
    }
    if (groups.size > 0) return groups;
  }

  // Strategy 2: connected components via extends/supports/defines edges
  const adj = new Map<string, Set<string>>();
  for (const n of nodes) adj.set(n.id, new Set());
  for (const e of fullData.edges) {
    if ((e.type === 'extends' || e.type === 'supports' || e.type === 'defines' || e.type === 'derived_from')
        && nodeSet.has(e.from) && nodeSet.has(e.to)) {
      adj.get(e.from)!.add(e.to);
      adj.get(e.to)!.add(e.from);
    }
  }

  const visited = new Set<string>();
  const groups = new Map<string, { sourceTitle: string; nodeIds: Set<string> }>();

  for (const n of nodes) {
    if (visited.has(n.id)) continue;
    // BFS to find connected component
    const component = new Set<string>();
    const queue = [n.id];
    while (queue.length) {
      const curr = queue.pop()!;
      if (visited.has(curr)) continue;
      visited.add(curr);
      component.add(curr);
      for (const neighbor of (adj.get(curr) ?? [])) {
        if (!visited.has(neighbor)) queue.push(neighbor);
      }
    }
    if (component.size < 2) continue;

    // Find the root: a node with no incoming extends (it's the top-level section/source)
    let root: N | undefined;
    const hasIncoming = new Set<string>();
    for (const e of fullData.edges) {
      if (e.type === 'extends' && component.has(e.from) && component.has(e.to)) {
        hasIncoming.add(e.from); // e.from extends e.to, so e.from is child
      }
    }
    for (const id of component) {
      if (!hasIncoming.has(id)) { root = nodeMap.get(id); break; }
    }
    if (!root) root = nodeMap.get([...component][0]);

    groups.set(root!.id, { sourceTitle: root!.title, nodeIds: component });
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

/** Draw a rounded blob path around hull points with padding */
function drawHullCloud(ctx: CanvasRenderingContext2D, hull: { x: number; y: number }[], pad: number): void {
  if (hull.length < 2) {
    // single point — draw circle
    ctx.beginPath();
    ctx.arc(hull[0].x, hull[0].y, pad, 0, Math.PI * 2);
    return;
  }
  if (hull.length === 2) {
    // two points — draw a capsule
    const [a, b] = hull;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const angle = Math.atan2(dy, dx);
    ctx.beginPath();
    ctx.arc(a.x, a.y, pad, angle + Math.PI / 2, angle - Math.PI / 2);
    ctx.arc(b.x, b.y, pad, angle - Math.PI / 2, angle + Math.PI / 2);
    ctx.closePath();
    return;
  }

  // Offset each edge outward by `pad`, then connect with arcs at vertices
  ctx.beginPath();
  const n = hull.length;
  for (let i = 0; i < n; i++) {
    const curr = hull[i];
    const next = hull[(i + 1) % n];
    const prev = hull[(i - 1 + n) % n];

    // direction from prev to curr
    const dx1 = curr.x - prev.x;
    const dy1 = curr.y - prev.y;
    const len1 = Math.hypot(dx1, dy1) || 1;
    // direction from curr to next
    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;
    const len2 = Math.hypot(dx2, dy2) || 1;

    // outward normals
    const nx1 = -dy1 / len1;
    const ny1 = dx1 / len1;
    const nx2 = -dy2 / len2;
    const ny2 = dx2 / len2;

    // arc around the vertex
    const startAngle = Math.atan2(ny1, nx1);
    const endAngle = Math.atan2(ny2, nx2);
    ctx.arc(curr.x, curr.y, pad, startAngle, endAngle, false);

    // line to the next offset point
    ctx.lineTo(next.x + nx2 * pad, next.y + ny2 * pad);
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

      const hullPad = Math.max(40, 52 / globalScale);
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

        // source title label at top-center of the group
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
        ctx.fillStyle = color + (dark ? 'bb' : '90');
        ctx.fillText(group.sourceTitle, centerX, minY - hullPad - 6);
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
