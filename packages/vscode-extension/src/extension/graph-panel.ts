import * as vscode from 'vscode';
import * as crypto from 'crypto';
import { runIkaiCli } from './cli-runner.js';

const POLL_INTERVAL_MS = 10_000;

interface GraphData {
  nodes: Array<{ id: string; title: string; type: string; namespace: string; file?: string }>;
  edges: Array<{ id: string; from: string; to: string; type: string; weight: number }>;
  namespaces?: string[];
}

/**
 * IKAI Graph Panel webview provider — T066
 * Creates WebviewPanel, sends graph data, handles postMessage protocol.
 * Polls CLI for graph data at a configurable interval — MUST NOT connect directly to Supabase.
 * Fetches all accessible namespaces; filtering is done client-side in the webview.
 */
export class IKAIGraphPanel {
  static currentPanel: IKAIGraphPanel | undefined;
  private readonly panel: vscode.WebviewPanel;
  private disposables: vscode.Disposable[] = [];
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private watcherDebounce: ReturnType<typeof setTimeout> | null = null;
  private lastHash = '';
  private lastPartialHash = '';
  /** Prevents concurrent fetch cycles from piling up. */
  private isFetching = false;
  /** After the first successful load, subsequent refreshes are silent. */
  private initialLoadDone = false;

  private constructor(panel: vscode.WebviewPanel, private extensionUri: vscode.Uri) {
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
    this.watchLocalFiles();
  }

  static createOrSwitchToPanel(extensionUri: vscode.Uri): void {
    if (IKAIGraphPanel.currentPanel) {
      IKAIGraphPanel.currentPanel.panel.reveal();
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      'ikaiGraph',
      'IKAI Knowledge Graph',
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(extensionUri, 'dist')],
      },
    );
    IKAIGraphPanel.currentPanel = new IKAIGraphPanel(panel, extensionUri);
  }

  /** Send traversal highlight data to the webview. */
  sendHighlight(payload: {
    visitedNodeIds: string[];
    citedNodeIds: string[];
    pathEdges: { from: string; to: string }[];
  }): void {
    void this.panel.webview.postMessage({ type: 'highlightTraversal', payload });
  }

  private async openNodeFile(file?: string, title?: string): Promise<void> {
    // Prefer direct file path from graph.json
    if (file) {
      const results = await vscode.workspace.findFiles(`**/${file}`, '**/node_modules/**', 1);
      if (results.length > 0) {
        const doc = await vscode.workspace.openTextDocument(results[0]!);
        await vscode.window.showTextDocument(doc, { preview: true });
        return;
      }
    }

    // Fallback: search recursively by slug
    if (title) {
      const slug = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80);
      const results = await vscode.workspace.findFiles(`**/nodes/**/${slug}.md`, '**/node_modules/**', 1);
      if (results.length > 0) {
        const doc = await vscode.workspace.openTextDocument(results[0]!);
        await vscode.window.showTextDocument(doc, { preview: true });
        return;
      }
      // Also try flat nodes/ for backward compat
      const flatResults = await vscode.workspace.findFiles(`**/nodes/${slug}.md`, '**/node_modules/**', 1);
      if (flatResults.length > 0) {
        const doc = await vscode.workspace.openTextDocument(flatResults[0]!);
        await vscode.window.showTextDocument(doc, { preview: true });
        return;
      }
    }

    vscode.window.showWarningMessage(`Node file not found${title ? `: ${title}` : ''}`);
  }

  private async fetchAndSend(): Promise<void> {
    if (this.isFetching) return;
    this.isFetching = true;
    try {
      await this.doFetch();
    } finally {
      this.isFetching = false;
    }
  }

  private async doFetch(): Promise<void> {
    const currentNamespace = await this.getCurrentNamespace();
    const isInitial = !this.initialLoadDone;

    if (currentNamespace) {
      if (isInitial) {
        // Phase 1 — fetch current namespace only (fast); shows full overlay
        void this.panel.webview.postMessage({
          type: 'graphLoading',
          payload: { status: `Loading ${currentNamespace.split('/').pop() ?? currentNamespace}…` },
        });
      }
      const nsResult = await runIkaiCli(['graph', '--namespace', currentNamespace]);
      if (nsResult.success && nsResult.data) {
        const json = JSON.stringify(nsResult.data);
        const hash = await this.hashString(json);
        if (hash !== this.lastPartialHash) {
          this.lastPartialHash = hash;
          void this.panel.webview.postMessage({
            type: 'graphUpdated',
            payload: { ...(nsResult.data as object), currentNamespace, partial: true },
          });
        } else if (isInitial) {
          // Even if hash matches, hide the overlay on first load
          void this.panel.webview.postMessage({ type: 'graphLoading', payload: null });
        }
      }
      if (isInitial) this.initialLoadDone = true;
      // Phase 2 — lazy-load all namespaces in the background
      void this.fetchAllNamespaces(currentNamespace, isInitial);
    } else {
      if (isInitial) {
        void this.panel.webview.postMessage({
          type: 'graphLoading',
          payload: { status: 'Loading graph…' },
        });
      }
      await this.fetchAllNamespaces(null, isInitial);
      if (isInitial) this.initialLoadDone = true;
    }
  }

  private async fetchAllNamespaces(currentNamespace: string | null, showIndicator: boolean): Promise<void> {
    if (showIndicator) {
      void this.panel.webview.postMessage({
        type: 'graphLoading',
        payload: { status: 'Loading all namespaces…', background: true },
      });
    }

    const result = await runIkaiCli(['graph']);

    if (showIndicator) {
      void this.panel.webview.postMessage({ type: 'graphLoading', payload: null });
    }

    if (!result.success || !result.data) {
      console.error('[ikai] graph fetch failed:', result.error);
      return;
    }

    const json = JSON.stringify(result.data);
    const hash = await this.hashString(json);
    if (hash === this.lastHash) return;
    this.lastHash = hash;

    const payload = currentNamespace
      ? { ...(result.data as object), currentNamespace }
      : result.data;

    void this.panel.webview.postMessage({ type: 'graphUpdated', payload });
  }

  private async getCurrentNamespace(): Promise<string | null> {
    try {
      const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri;
      if (!workspaceRoot) return null;
      const configUri = vscode.Uri.joinPath(workspaceRoot, '.ikai', 'config.yaml');
      const raw = await vscode.workspace.fs.readFile(configUri);
      const content = Buffer.from(raw).toString('utf-8');
      const match = content.match(/^namespace:\s*["']?([^"'\r\n]+?)["']?\s*$/m);
      return match ? match[1]!.trim() : null;
    } catch {
      return null;
    }
  }

  private startPolling(): void {
    const interval = vscode.workspace
      .getConfiguration('ikai')
      .get<number>('graphRefreshInterval', POLL_INTERVAL_MS);

    this.pollTimer = setInterval(() => void this.fetchAndSend(), interval);
  }

  private async hashString(s: string): Promise<string> {
    return crypto.createHash('sha256').update(s).digest('hex');
  }

  /** Watch .ikai/graph.json and nodes/ for changes to trigger immediate refresh.
   *  Debounced 1 s to avoid re-entrancy when the CLI itself writes graph.json. */
  private watchLocalFiles(): void {
    const graphWatcher = vscode.workspace.createFileSystemWatcher('**/.ikai/graph.json');
    const nodesWatcher = vscode.workspace.createFileSystemWatcher('**/nodes/**/*.md');

    const refresh = () => {
      if (this.watcherDebounce) clearTimeout(this.watcherDebounce);
      this.watcherDebounce = setTimeout(() => void this.fetchAndSend(), 1000);
    };
    graphWatcher.onDidChange(refresh);
    graphWatcher.onDidCreate(refresh);
    nodesWatcher.onDidChange(refresh);
    nodesWatcher.onDidCreate(refresh);
    nodesWatcher.onDidDelete(refresh);

    this.disposables.push(graphWatcher, nodesWatcher);
  }

  private handleMessage(message: { type: string; payload?: unknown }): void {
    if (message.type === 'requestGraph') {
      void this.fetchAndSend();
      return;
    }

    if (message.type === 'attachToChat') {
      const payload = message.payload as { id?: string } | undefined;
      if (payload?.id) {
        void vscode.commands.executeCommand('ikai.attachToChat', payload.id);
      }
      return;
    }

    if (message.type === 'openNodeFile') {
      const payload = message.payload as { nodeId?: string; title?: string; namespace?: string; file?: string } | undefined;
      if (payload) {
        void this.openNodeFile(payload.file, payload.title);
      }
    }
  }

  private getWebviewHtml(): string {
    const webviewUri = this.panel.webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview.js'),
    );
    const nonce = crypto.randomBytes(16).toString('hex');
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline';">
  <title>IKAI Graph</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; height: 100%; overflow: hidden; }
    body {
      font-family: var(--vscode-font-family, system-ui, sans-serif);
      font-size: var(--vscode-font-size, 13px);
      color: var(--vscode-foreground);
      background: var(--vscode-editor-background);
    }
    button, input, select {
      font: inherit;
      color: var(--vscode-input-foreground, var(--vscode-foreground));
      background: var(--vscode-input-background);
      border: 1px solid var(--vscode-input-border, transparent);
      border-radius: 2px;
      outline: none;
    }
    input:focus, select:focus { border-color: var(--vscode-focusBorder); }
    button {
      cursor: pointer;
      padding: 4px 10px;
      background: var(--vscode-button-secondaryBackground);
      color: var(--vscode-button-secondaryForeground);
      border: none;
      border-radius: 2px;
    }
    button:hover { background: var(--vscode-button-secondaryHoverBackground); }
    button.primary {
      background: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
    }
    button.primary:hover { background: var(--vscode-button-hoverBackground); }
    button:disabled { opacity: 0.5; cursor: default; }

    .shell {
      display: flex;
      flex-direction: column;
      width: 100vw;
      height: 100vh;
    }

    /* ── toolbar ── */
    .toolbar {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 6px 8px;
      border-bottom: 1px solid var(--vscode-panel-border);
      background: var(--vscode-sideBar-background);
      flex-shrink: 0;
    }
    .toolbar input[type="text"] { width: 160px; padding: 3px 6px; }
    .toolbar select { padding: 3px 4px; }
    .toolbar .sep {
      width: 1px;
      height: 18px;
      background: var(--vscode-panel-border);
      margin: 0 2px;
    }
    .toolbar .stats {
      margin-left: auto;
      font-size: 11px;
      color: var(--vscode-descriptionForeground);
    }

    /* ── main area: graph + optional inspector ── */
    .main {
      flex: 1;
      display: flex;
      min-height: 0;
      position: relative;
      overflow: hidden;
    }
    #graph-container { flex: 1; min-width: 0; }
    #empty-state {
      display: none;
      position: absolute;
      inset: 0;
      justify-content: center;
      align-items: center;
      text-align: center;
      color: var(--vscode-descriptionForeground);
      font-size: 13px;
      pointer-events: none;
    }
    #empty-state.visible { display: flex; }

    /* ── loading overlay ── */
    #loading-overlay {
      display: none;
      position: absolute;
      inset: 0;
      justify-content: center;
      align-items: center;
      flex-direction: column;
      gap: 12px;
      background: var(--vscode-editor-background);
      z-index: 10;
      pointer-events: none;
    }
    #loading-overlay.visible { display: flex; }
    .spinner {
      width: 28px;
      height: 28px;
      border: 3px solid var(--vscode-panel-border);
      border-top-color: var(--vscode-progressBar-background, #0e70c0);
      border-radius: 50%;
      animation: spin 0.7s linear infinite;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    .loading-status {
      font-size: 12px;
      color: var(--vscode-descriptionForeground);
    }
    #inspector {
      width: 280px;
      position: absolute;
      right: 0;
      top: 0;
      bottom: 0;
      z-index: 20;
      border-left: 1px solid var(--vscode-panel-border);
      background: #ffffff;
      overflow: hidden;
      display: none;
    }
    #inspector.open { display: flex; flex-direction: column; }
    .inspector-body {
      padding: 10px 12px;
      flex: 1;
      min-height: 0;
      overflow-y: auto;
    }
    .inspector-body .node-title {
      font-size: 14px;
      font-weight: 600;
      margin-bottom: 6px;
    }
    .inspector-body .badge {
      display: inline-block;
      padding: 1px 6px;
      border-radius: 2px;
      font-size: 11px;
      margin-bottom: 8px;
    }
    .inspector-body .field-label {
      font-size: 11px;
      color: var(--vscode-descriptionForeground);
      text-transform: uppercase;
      letter-spacing: 0.05em;
      margin: 8px 0 2px;
    }
    .inspector-body .body-text {
      font-size: 12px;
      line-height: 1.5;
      white-space: pre-wrap;
      word-break: break-word;
      background: var(--vscode-editor-background, #1e1e1e);
      border: 1px solid var(--vscode-panel-border, #333);
      border-radius: 3px;
      padding: 8px;
      max-height: 300px;
      overflow-y: auto;
    }
    .inspector-body .meta {
      font-size: 11px;
      color: var(--vscode-descriptionForeground);
    }
    .inspector-body .mono {
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 11px;
      word-break: break-all;
      color: var(--vscode-textLink-foreground);
    }
    .inspector-body .close-btn {
      float: right;
      background: none;
      font-size: 16px;
      line-height: 1;
      padding: 0 4px;
      color: var(--vscode-foreground);
    }
    .inspector-actions {
      margin-top: 12px;
      display: flex;
      gap: 6px;
    }
    /* ── background loading indicator in toolbar ── */
    #bg-loading {
      display: none;
      align-items: center;
      gap: 5px;
      font-size: 11px;
      color: var(--vscode-descriptionForeground);
    }
    #bg-loading.visible { display: flex; }
    .mini-spinner {
      width: 10px;
      height: 10px;
      border: 2px solid var(--vscode-panel-border);
      border-top-color: var(--vscode-progressBar-background, #0e70c0);
      border-radius: 50%;
      animation: spin 0.7s linear infinite;
      flex-shrink: 0;
    }
  </style>
</head>
<body>
  <div class="shell">
    <div class="toolbar">
      <input type="text" id="search" placeholder="Search...">
      <select id="type-filter">
        <option value="">All types</option>
        <option value="concept">concept</option>
        <option value="entity">entity</option>
        <option value="claim">claim</option>
        <option value="source">source</option>
        <option value="question">question</option>
        <option value="synthesis">synthesis</option>
        <option value="section">section</option>
      </select>
      <select id="namespace-filter">
        <option value="">All namespaces</option>
      </select>
      <div class="sep"></div>
      <button id="fit-btn">Fit</button>
      <button id="refresh-btn">Refresh</button>
      <button id="clear-hl-btn" disabled title="Clear traversal highlight">Clear HL</button>
      <button id="attach-btn" class="primary" disabled>Attach</button>
      <span class="stats"><span id="visible-nodes">0</span> nodes · <span id="visible-edges">0</span> edges</span>
      <span id="bg-loading"><span class="mini-spinner"></span><span id="bg-loading-text">Loading…</span></span>
    </div>
    <div class="main">
      <div id="graph-container"></div>
      <div id="loading-overlay" class="visible">
        <div class="spinner"></div>
        <div class="loading-status" id="loading-status">Loading&hellip;</div>
      </div>
      <div id="empty-state">No nodes match filters</div>
      <aside id="inspector">
        <div class="inspector-body" id="inspector-body"></div>
      </aside>
    </div>
  </div>
  <script nonce="${nonce}" src="${webviewUri}"></script>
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
