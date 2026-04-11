import * as vscode from 'vscode';
import { runIkaiCli } from './cli-runner.js';

const POLL_INTERVAL_MS = 10_000;

interface GraphData {
  nodes: Array<{ id: string; title: string; type: string; namespace: string }>;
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
  private lastHash = '';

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

  private async fetchAndSend(): Promise<void> {
    const result = await runIkaiCli(['graph', '--json']);
    if (!result.success || !result.data) {
      console.error('[ikai] graph fetch failed:', result.error);
      return;
    }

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
      return;
    }

    if (message.type === 'attachToChat') {
      const payload = message.payload as { id?: string } | undefined;
      if (payload?.id) {
        void vscode.commands.executeCommand('ikai.attachToChat', payload.id);
      }
    }
  }

  private getWebviewHtml(): string {
    const webviewUri = this.panel.webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview.js'),
    );
    const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)))
      .map(b => b.toString(16).padStart(2, '0')).join('');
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

    /* ── inspector sidebar ── */
    #inspector {
      width: 280px;
      flex-shrink: 0;
      border-left: 1px solid var(--vscode-panel-border);
      background: var(--vscode-sideBar-background);
      overflow-y: auto;
      display: none;
    }
    #inspector.open { display: block; }
    .inspector-body { padding: 10px 12px; }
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
      <button id="attach-btn" class="primary" disabled>Attach</button>
      <span class="stats"><span id="visible-nodes">0</span> nodes · <span id="visible-edges">0</span> edges</span>
    </div>
    <div class="main">
      <div id="graph-container"></div>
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
