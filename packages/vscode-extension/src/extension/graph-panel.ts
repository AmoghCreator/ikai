import * as vscode from 'vscode';
import { runIkaiCli } from './cli-runner.js';

const POLL_INTERVAL_MS = 10_000;

interface GraphData {
  nodes: Array<{ id: string; title: string; type: string; namespace: string; confidence: number }>;
  edges: Array<{ id: string; from: string; to: string; type: string; weight: number }>;
}

/**
 * IKAI Graph Panel webview provider — T066
 * Creates WebviewPanel, sends graph data, handles postMessage protocol.
 * Polls CLI for graph data at a configurable interval — MUST NOT connect directly to Supabase.
 */
export class IKAIGraphPanel {
  static currentPanel: IKAIGraphPanel | undefined;
  private readonly panel: vscode.WebviewPanel;
  private disposables: vscode.Disposable[] = [];
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private lastHash = '';

  private constructor(panel: vscode.WebviewPanel, private namespace: string) {
    this.panel = panel;
    this.panel.webview.html = this.getWebviewHtml();

    this.panel.webview.onDidReceiveMessage(
      (message: { type: string; payload?: unknown }) => this.handleMessage(message),
      null,
      this.disposables,
    );

    this.panel.onDidDispose(() => this.dispose(), null, this.disposables);
    void this.fetchAndSend();
    this.startPolling();
  }

  static createOrSwitchToPanel(namespace: string): void {
    if (IKAIGraphPanel.currentPanel) {
      IKAIGraphPanel.currentPanel.panel.reveal();
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      'ikaiGraph',
      'IKAI Knowledge Graph',
      vscode.ViewColumn.One,
      { enableScripts: true, retainContextWhenHidden: true },
    );
    IKAIGraphPanel.currentPanel = new IKAIGraphPanel(panel, namespace);
  }

  private async fetchAndSend(): Promise<void> {
    const result = await runIkaiCli(['graph', '--namespace', this.namespace]);
    if (!result.success || !result.data) return;

    const json = JSON.stringify(result.data);
    const hash = await this.hashString(json);
    if (hash === this.lastHash) return;
    this.lastHash = hash;

    void this.panel.webview.postMessage({ type: 'graphUpdated', payload: result.data });
  }

  private startPolling(): void {
    const interval = vscode.workspace
      .getConfiguration('ikai')
      .get<number>('graphRefreshInterval', POLL_INTERVAL_MS);

    this.pollTimer = setInterval(() => void this.fetchAndSend(), interval);
  }

  private async hashString(s: string): Promise<string> {
    const buf = Buffer.from(s);
    const hashBuf = buf.slice(0, 64);
    return hashBuf.toString('base64');
  }

  private handleMessage(message: { type: string; payload?: unknown }): void {
    if (message.type === 'requestGraph') {
      void this.fetchAndSend();
    }
  }

  private getWebviewHtml(): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>IKAI Knowledge Graph</title>
  <style>
    body { margin: 0; overflow: hidden; background: #1e1e1e; color: #d4d4d4; font-family: sans-serif; }
    #graph-container { width: 100vw; height: 100vh; }
    #inspector { position: fixed; right: 0; top: 0; width: 300px; height: 100vh; background: #252526; overflow-y: auto; padding: 1rem; box-sizing: border-box; display: none; }
    #inspector.visible { display: block; }
    #controls { position: fixed; top: 8px; left: 8px; display: flex; gap: 8px; flex-wrap: wrap; }
    #controls input, #controls select { background: #3c3c3c; color: #d4d4d4; border: 1px solid #555; padding: 4px 8px; border-radius: 4px; }
    button { background: #0e639c; color: white; border: none; padding: 4px 12px; border-radius: 4px; cursor: pointer; }
  </style>
</head>
<body>
  <div id="controls">
    <input type="text" id="search" placeholder="Search nodes...">
    <select id="type-filter">
      <option value="">All types</option>
      <option value="concept">concept</option>
      <option value="entity">entity</option>
      <option value="claim">claim</option>
      <option value="source">source</option>
      <option value="question">question</option>
      <option value="synthesis">synthesis</option>
    </select>
    <button id="attach-btn">Attach to Chat</button>
  </div>
  <div id="graph-container"></div>
  <div id="inspector"></div>
  <script>
    const vscode = acquireVsCodeApi();
    let graphData = { nodes: [], edges: [] };
    let selectedNode = null;

    window.addEventListener('message', (event) => {
      const msg = event.data;
      if (msg.type === 'graphUpdated') {
        graphData = msg.payload;
        renderGraph();
      }
    });

    function renderGraph() {
      const container = document.getElementById('graph-container');
      const search = document.getElementById('search').value.toLowerCase();
      const typeFilter = document.getElementById('type-filter').value;
      let nodes = graphData.nodes || [];
      if (search) nodes = nodes.filter(n => n.title.toLowerCase().includes(search));
      if (typeFilter) nodes = nodes.filter(n => n.type === typeFilter);
      const nodeIds = new Set(nodes.map(n => n.id));
      const edges = (graphData.edges || []).filter(e => nodeIds.has(e.from) && nodeIds.has(e.to));
      container.innerHTML = '<p style="padding:1rem;color:#888">Graph loaded: ' + nodes.length + ' nodes, ' + edges.length + ' edges. (force-graph rendering requires bundle build)</p>';
    }

    document.getElementById('search').addEventListener('input', renderGraph);
    document.getElementById('type-filter').addEventListener('change', renderGraph);
    document.getElementById('attach-btn').addEventListener('click', () => {
      if (selectedNode) vscode.postMessage({ type: 'attachToChat', payload: selectedNode });
    });

    vscode.postMessage({ type: 'requestGraph' });
  </script>
</body>
</html>`;
  }

  dispose(): void {
    IKAIGraphPanel.currentPanel = undefined;
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.panel.dispose();
    for (const d of this.disposables) d.dispose();
  }
}
