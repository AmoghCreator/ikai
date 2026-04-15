import { DuckDBInstance } from '@duckdb/node-api';
import { join } from 'path';
import { readFileSync, existsSync } from 'fs';
import type {
  Node,
  Edge,
  OperationLogEntry,
  RawSource,
  CreateNodeInput,
  CreateEdgeInput,
  CreateOperationLogEntryInput,
  CreateRawSourceInput,
  UpdateNodeInput,
  StoreResult,
  GraphIndex,
} from '../schema/types.js';
import { STORE_ERROR_CODES } from '../schema/types.js';

export class LocalStore {
  private instance: DuckDBInstance | null = null;
  private dbPath: string;

  constructor(dbPath?: string) {
    // Default to in-memory DB — the local store is a per-process cache
    // rebuilt from graph.json on every init(), so a file-based DB only adds
    // exclusive lock contention when multiple ikai processes run concurrently.
    // Tests that need durable storage can pass an explicit path.
    this.dbPath = dbPath ?? ':memory:';
  }

  async connect(): Promise<void> {
    this.instance = await DuckDBInstance.create(this.dbPath);
    await this.ensureSchema();
  }

  private async query<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    if (!this.instance) throw new Error('LocalStore not connected. Call connect() first.');
    const conn = await this.instance.connect();
    try {
      const prepared = await conn.prepare(sql);
      params.forEach((p, i) => {
        if (p === null || p === undefined) {
          prepared.bindNull(i + 1);
        } else {
          prepared.bindVarchar(i + 1, String(p));
        }
      });
      const reader = await prepared.runAndReadAll();
      return reader.getRowObjects() as T[];
    } finally {
      conn.closeSync();
    }
  }

  private async run(sql: string, params: unknown[] = []): Promise<void> {
    if (!this.instance) throw new Error('LocalStore not connected. Call connect() first.');
    const conn = await this.instance.connect();
    try {
      const prepared = await conn.prepare(sql);
      params.forEach((p, i) => {
        if (p === null || p === undefined) {
          prepared.bindNull(i + 1);
        } else if (typeof p === 'number') {
          prepared.bindDouble(i + 1, p);
        } else {
          prepared.bindVarchar(i + 1, String(p));
        }
      });
      await prepared.run();
    } finally {
      conn.closeSync();
    }
  }

  private async ensureSchema(): Promise<void> {
    const conn = await this.instance!.connect();
    try {
      await conn.run(`
        CREATE TABLE IF NOT EXISTS nodes (
          id TEXT PRIMARY KEY,
          namespace TEXT NOT NULL,
          type TEXT NOT NULL,
          title TEXT NOT NULL,
          body TEXT,
          sources TEXT NOT NULL DEFAULT '[]',
          authority TEXT NOT NULL,
          last_confirmed_at TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `);

      await conn.run(`
        CREATE TABLE IF NOT EXISTS edges (
          id TEXT PRIMARY KEY,
          from_node TEXT NOT NULL,
          to_node TEXT NOT NULL,
          type TEXT NOT NULL,
          weight DOUBLE NOT NULL DEFAULT 0.5,
          authored_by TEXT NOT NULL,
          namespace TEXT NOT NULL,
          created_at TEXT NOT NULL
        )
      `);

      await conn.run(`
        CREATE TABLE IF NOT EXISTS operation_log (
          id TEXT PRIMARY KEY,
          operation TEXT NOT NULL,
          namespace TEXT NOT NULL,
          target_id TEXT,
          actor TEXT NOT NULL,
          payload TEXT,
          created_at TEXT NOT NULL
        )
      `);

      await conn.run(`
        CREATE TABLE IF NOT EXISTS raw_sources (
          id TEXT PRIMARY KEY,
          namespace TEXT NOT NULL,
          filename TEXT NOT NULL,
          content_hash TEXT NOT NULL UNIQUE,
          storage_path TEXT NOT NULL,
          ingested_by TEXT NOT NULL,
          created_at TEXT NOT NULL
        )
      `);
    } finally {
      conn.closeSync();
    }
  }

  private makeUuid(): string {
    return crypto.randomUUID();
  }

  private now(): string {
    return new Date().toISOString();
  }

  // ── Nodes ──────────────────────────────────────────────────────────────────

  async createNode(input: CreateNodeInput): Promise<StoreResult<Node>> {
    const node: Node = {
      id: this.makeUuid(),
      ...input,
      sources: input.sources ?? [],
      created_at: this.now(),
      updated_at: this.now(),
    };
    try {
      await this.run(
        `INSERT INTO nodes VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          node.id, node.namespace, node.type, node.title,
          node.body ?? null, JSON.stringify(node.sources),
          node.authority, node.last_confirmed_at,
          node.created_at, node.updated_at,
        ],
      );
      return { data: node, error: null };
    } catch (err) {
      return { data: null, error: { code: STORE_ERROR_CODES.UNKNOWN, message: String(err) } };
    }
  }

  async getNode(id: string): Promise<StoreResult<Node>> {
    try {
      const rows = await this.query<Record<string, string>>('SELECT * FROM nodes WHERE id = ?', [id]);
      if (rows.length === 0) {
        return { data: null, error: { code: STORE_ERROR_CODES.NODE_NOT_FOUND, message: `Node ${id} not found` } };
      }
      return { data: this.rowToNode(rows[0]!), error: null };
    } catch (err) {
      return { data: null, error: { code: STORE_ERROR_CODES.UNKNOWN, message: String(err) } };
    }
  }

  async resolveNodeByPrefix(prefix: string): Promise<StoreResult<Node>> {
    try {
      // Exact match first (fast path for full UUIDs)
      const exact = await this.query<Record<string, string>>('SELECT * FROM nodes WHERE id = ?', [prefix]);
      if (exact.length === 1) {
        return { data: this.rowToNode(exact[0]!), error: null };
      }

      // Prefix match — use parameterised LIKE to avoid SQL injection
      const likePattern = prefix.replace(/[%_]/g, '') + '%';
      const matches = await this.query<Record<string, string>>(
        'SELECT * FROM nodes WHERE id LIKE ? LIMIT 2',
        [likePattern],
      );
      if (matches.length === 0) {
        return { data: null, error: { code: STORE_ERROR_CODES.NODE_NOT_FOUND, message: `No node matching prefix "${prefix}"` } };
      }
      if (matches.length > 1) {
        return { data: null, error: { code: STORE_ERROR_CODES.AMBIGUOUS_PREFIX, message: `Prefix "${prefix}" matches multiple nodes — provide more characters` } };
      }
      return { data: this.rowToNode(matches[0]!), error: null };
    } catch (err) {
      return { data: null, error: { code: STORE_ERROR_CODES.UNKNOWN, message: String(err) } };
    }
  }

  async updateNode(id: string, update: UpdateNodeInput): Promise<StoreResult<Node>> {
    const existing = await this.getNode(id);
    if (!existing.data) return { data: null, error: existing.error };

    const updated: Node = {
      ...existing.data,
      ...update,
      updated_at: this.now(),
    };
    try {
      await this.run(
        `UPDATE nodes SET title=?, body=?, sources=?, last_confirmed_at=?, updated_at=? WHERE id=?`,
        [
          updated.title, updated.body ?? null,
          JSON.stringify(updated.sources),
          updated.last_confirmed_at, updated.updated_at, id,
        ],
      );
      return { data: updated, error: null };
    } catch (err) {
      return { data: null, error: { code: STORE_ERROR_CODES.UNKNOWN, message: String(err) } };
    }
  }

  async deleteNode(id: string): Promise<StoreResult<{ deletedCount: number }>> {
    try {
      await this.run('DELETE FROM edges WHERE from_node = ? OR to_node = ?', [id, id]);
      await this.run('DELETE FROM nodes WHERE id = ?', [id]);
      return { data: { deletedCount: 1 }, error: null };
    } catch (err) {
      return { data: null, error: { code: STORE_ERROR_CODES.UNKNOWN, message: String(err) } };
    }
  }

  async deleteNamespace(namespace: string): Promise<StoreResult<{ deletedNodes: number; deletedEdges: number }>> {
    try {
      await this.run('DELETE FROM edges WHERE namespace = ?', [namespace]);
      await this.run('DELETE FROM nodes WHERE namespace = ?', [namespace]);
      return { data: { deletedNodes: 0, deletedEdges: 0 }, error: null };
    } catch (err) {
      return { data: null, error: { code: STORE_ERROR_CODES.UNKNOWN, message: String(err) } };
    }
  }

  async listNodesByNamespace(namespace: string): Promise<StoreResult<Node[]>> {
    try {
      const rows = await this.query<Record<string, string>>(
        'SELECT * FROM nodes WHERE namespace = ? ORDER BY created_at DESC',
        [namespace],
      );
      return { data: rows.map((r) => this.rowToNode(r)), error: null };
    } catch (err) {
      return { data: null, error: { code: STORE_ERROR_CODES.UNKNOWN, message: String(err) } };
    }
  }

  async listAllNodes(): Promise<StoreResult<Node[]>> {
    try {
      const rows = await this.query<Record<string, string>>(
        'SELECT * FROM nodes ORDER BY created_at DESC',
        [],
      );
      return { data: rows.map((r) => this.rowToNode(r)), error: null };
    } catch (err) {
      return { data: null, error: { code: STORE_ERROR_CODES.UNKNOWN, message: String(err) } };
    }
  }

  async listNamespaces(): Promise<StoreResult<string[]>> {
    try {
      const rows = await this.query<{ namespace: string }>(
        'SELECT DISTINCT namespace FROM nodes ORDER BY namespace',
        [],
      );
      return { data: rows.map((r) => r.namespace), error: null };
    } catch (err) {
      return { data: null, error: { code: STORE_ERROR_CODES.UNKNOWN, message: String(err) } };
    }
  }

  async findNodesByTitle(namespace: string, title: string): Promise<StoreResult<Node[]>> {
    try {
      const rows = await this.query<Record<string, string>>(
        `SELECT * FROM nodes WHERE namespace = ? AND lower(title) LIKE lower(?) LIMIT 20`,
        [namespace, `%${title}%`],
      );
      return { data: rows.map((r) => this.rowToNode(r)), error: null };
    } catch (err) {
      return { data: null, error: { code: STORE_ERROR_CODES.UNKNOWN, message: String(err) } };
    }
  }

  /**
   * Search nodes across ALL namespaces by token-based keyword match on title and body.
   * The query is split into individual tokens; a node matches if ANY token appears in its
   * title or body. Results are ranked by match density: title hits score 2, body hits 1,
   * with tie-breaking by total matching token count then recency.
   */
  async searchNodes(query: string, limit: number = 30): Promise<StoreResult<Node[]>> {
    try {
      const tokens = query
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter(Boolean);

      if (tokens.length === 0) return { data: [], error: null };

      // Build per-token LIKE conditions and a score expression
      // Score = sum of (2 if title matches + 1 if body matches) across all tokens
      const whereFragments: string[] = [];
      const scoreFragments: string[] = [];
      const params: string[] = [];

      for (const token of tokens) {
        const t = `%${token}%`;
        whereFragments.push(`(lower(title) LIKE ? OR lower(body) LIKE ?)`);
        scoreFragments.push(
          `(CASE WHEN lower(title) LIKE ? THEN 2 ELSE 0 END + CASE WHEN lower(body) LIKE ? THEN 1 ELSE 0 END)`,
        );
        params.push(t, t, t, t);
      }

      const sql = `
        SELECT *,
          (${scoreFragments.join(' + ')}) AS _score
        FROM nodes
        WHERE ${whereFragments.join(' OR ')}
        ORDER BY _score DESC, created_at DESC
        LIMIT ?`;

      const rows = await this.query<Record<string, string>>(sql, [...params, String(limit)]);
      return { data: rows.map((r) => this.rowToNode(r)), error: null };
    } catch (err) {
      return { data: null, error: { code: STORE_ERROR_CODES.UNKNOWN, message: String(err) } };
    }
  }

  async upsertNode(node: Node): Promise<StoreResult<Node>> {
    try {
      await this.run(
        `INSERT OR REPLACE INTO nodes VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          node.id, node.namespace, node.type, node.title,
          node.body ?? null, JSON.stringify(node.sources),
          node.authority, node.last_confirmed_at,
          node.created_at, node.updated_at,
        ],
      );
      return { data: node, error: null };
    } catch (err) {
      return { data: null, error: { code: STORE_ERROR_CODES.UNKNOWN, message: String(err) } };
    }
  }

  // ── Edges ──────────────────────────────────────────────────────────────────

  async createEdge(input: CreateEdgeInput): Promise<StoreResult<Edge>> {
    const edge: Edge = {
      id: this.makeUuid(),
      ...input,
      created_at: this.now(),
    };
    try {
      await this.run(
        `INSERT INTO edges VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          edge.id, edge.from_node, edge.to_node, edge.type,
          edge.weight, edge.authored_by, edge.namespace, edge.created_at,
        ],
      );
      return { data: edge, error: null };
    } catch (err) {
      return { data: null, error: { code: STORE_ERROR_CODES.UNKNOWN, message: String(err) } };
    }
  }

  async getEdge(id: string): Promise<StoreResult<Edge>> {
    try {
      const rows = await this.query<Record<string, string>>('SELECT * FROM edges WHERE id = ?', [id]);
      if (rows.length === 0) {
        return { data: null, error: { code: STORE_ERROR_CODES.EDGE_NOT_FOUND, message: `Edge ${id} not found` } };
      }
      return { data: this.rowToEdge(rows[0]!), error: null };
    } catch (err) {
      return { data: null, error: { code: STORE_ERROR_CODES.UNKNOWN, message: String(err) } };
    }
  }

  async deleteEdge(id: string): Promise<StoreResult<{ deletedCount: number }>> {
    try {
      await this.run('DELETE FROM edges WHERE id = ?', [id]);
      return { data: { deletedCount: 1 }, error: null };
    } catch (err) {
      return { data: null, error: { code: STORE_ERROR_CODES.UNKNOWN, message: String(err) } };
    }
  }

  async listEdgesFromNode(nodeId: string): Promise<StoreResult<Edge[]>> {
    try {
      const rows = await this.query<Record<string, string>>(
        'SELECT * FROM edges WHERE from_node = ?',
        [nodeId],
      );
      return { data: rows.map((r) => this.rowToEdge(r)), error: null };
    } catch (err) {
      return { data: null, error: { code: STORE_ERROR_CODES.UNKNOWN, message: String(err) } };
    }
  }

  async listEdgesToNode(nodeId: string): Promise<StoreResult<Edge[]>> {
    try {
      const rows = await this.query<Record<string, string>>(
        'SELECT * FROM edges WHERE to_node = ?',
        [nodeId],
      );
      return { data: rows.map((r) => this.rowToEdge(r)), error: null };
    } catch (err) {
      return { data: null, error: { code: STORE_ERROR_CODES.UNKNOWN, message: String(err) } };
    }
  }

  async listEdgesByNamespace(namespace: string): Promise<StoreResult<Edge[]>> {
    try {
      const rows = await this.query<Record<string, string>>(
        'SELECT * FROM edges WHERE namespace = ?',
        [namespace],
      );
      return { data: rows.map((r) => this.rowToEdge(r)), error: null };
    } catch (err) {
      return { data: null, error: { code: STORE_ERROR_CODES.UNKNOWN, message: String(err) } };
    }
  }

  async listAllEdges(): Promise<StoreResult<Edge[]>> {
    try {
      const rows = await this.query<Record<string, string>>(
        'SELECT * FROM edges ORDER BY created_at DESC',
        [],
      );
      return { data: rows.map((r) => this.rowToEdge(r)), error: null };
    } catch (err) {
      return { data: null, error: { code: STORE_ERROR_CODES.UNKNOWN, message: String(err) } };
    }
  }

  async upsertEdge(edge: Edge): Promise<StoreResult<Edge>> {
    try {
      await this.run(
        `INSERT OR REPLACE INTO edges VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          edge.id, edge.from_node, edge.to_node, edge.type,
          edge.weight, edge.authored_by, edge.namespace, edge.created_at,
        ],
      );
      return { data: edge, error: null };
    } catch (err) {
      return { data: null, error: { code: STORE_ERROR_CODES.UNKNOWN, message: String(err) } };
    }
  }

  // ── Operation Log ──────────────────────────────────────────────────────────

  async appendLog(input: CreateOperationLogEntryInput): Promise<StoreResult<OperationLogEntry>> {
    const entry: OperationLogEntry = {
      id: this.makeUuid(),
      ...input,
      created_at: this.now(),
    };
    try {
      await this.run(
        `INSERT INTO operation_log VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          entry.id, entry.operation, entry.namespace,
          entry.target_id ?? null,
          entry.actor,
          entry.payload ? JSON.stringify(entry.payload) : null,
          entry.created_at,
        ],
      );
      return { data: entry, error: null };
    } catch (err) {
      return { data: null, error: { code: STORE_ERROR_CODES.UNKNOWN, message: String(err) } };
    }
  }

  // ── Raw Sources ────────────────────────────────────────────────────────────

  async createRawSource(input: CreateRawSourceInput): Promise<StoreResult<RawSource>> {
    const source: RawSource = {
      id: this.makeUuid(),
      ...input,
      created_at: this.now(),
    };
    try {
      await this.run(
        `INSERT INTO raw_sources VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          source.id, source.namespace, source.filename,
          source.content_hash, source.storage_path,
          source.ingested_by, source.created_at,
        ],
      );
      return { data: source, error: null };
    } catch (err) {
      return { data: null, error: { code: STORE_ERROR_CODES.UNKNOWN, message: String(err) } };
    }
  }

  async getRawSourceByHash(contentHash: string): Promise<StoreResult<RawSource | null>> {
    try {
      const rows = await this.query<Record<string, string>>(
        'SELECT * FROM raw_sources WHERE content_hash = ?',
        [contentHash],
      );
      if (rows.length === 0) return { data: null, error: null };
      return { data: this.rowToRawSource(rows[0]!), error: null };
    } catch (err) {
      return { data: null, error: { code: STORE_ERROR_CODES.UNKNOWN, message: String(err) } };
    }
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  private rowToNode(row: Record<string, string>): Node {
    return {
      id: row['id']!,
      namespace: row['namespace']!,
      type: row['type'] as Node['type'],
      title: row['title']!,
      body: row['body'] ?? null,
      sources: JSON.parse(row['sources'] ?? '[]') as string[],
      authority: row['authority']!,
      last_confirmed_at: row['last_confirmed_at']!,
      created_at: row['created_at']!,
      updated_at: row['updated_at']!,
    };
  }

  private rowToEdge(row: Record<string, string>): Edge {
    return {
      id: row['id']!,
      from_node: row['from_node']!,
      to_node: row['to_node']!,
      type: row['type'] as Edge['type'],
      weight: parseFloat(row['weight'] ?? '0.5'),
      authored_by: row['authored_by']!,
      namespace: row['namespace']!,
      created_at: row['created_at']!,
    };
  }

  private rowToRawSource(row: Record<string, string>): RawSource {
    return {
      id: row['id']!,
      namespace: row['namespace']!,
      filename: row['filename']!,
      content_hash: row['content_hash']!,
      storage_path: row['storage_path']!,
      ingested_by: row['ingested_by']!,
      created_at: row['created_at']!,
    };
  }

  /**
   * Load nodes and edges from a local .ikai/graph.json into DuckDB.
   * Clears existing data for the namespace and bulk-inserts from the index.
   */
  async loadFromGraphJson(graphJsonPath: string): Promise<void> {
    if (!existsSync(graphJsonPath)) return;
    const raw = readFileSync(graphJsonPath, 'utf-8');
    const index: GraphIndex = JSON.parse(raw);
    const ns = index.namespace;

    // Clear existing data for this namespace
    await this.run('DELETE FROM edges WHERE namespace = ?', [ns]);
    await this.run('DELETE FROM nodes WHERE namespace = ?', [ns]);

    const now = this.now();
    for (const entry of index.nodes) {
      await this.run(
        `INSERT INTO nodes (id, namespace, type, title, body, sources, authority, last_confirmed_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           type = excluded.type, title = excluded.title, body = excluded.body,
           sources = excluded.sources, authority = excluded.authority,
           last_confirmed_at = excluded.last_confirmed_at, updated_at = excluded.updated_at`,
        [
          entry.id,
          ns,
          entry.type ?? 'claim',
          entry.title,
          entry.body ?? '',
          JSON.stringify(entry.sources ?? []),
          entry.authority ?? 'human',
          entry.last_confirmed_at ?? now,
          entry.created_at ?? now,
          entry.updated_at ?? now,
        ],
      );
    }

    for (const edge of index.edges) {
      await this.run(
        `INSERT INTO edges (id, from_node, to_node, type, weight, authored_by, namespace, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           type = excluded.type, weight = excluded.weight`,
        [
          edge.id,
          edge.from,
          edge.to,
          edge.type ?? 'related_to',
          edge.weight ?? 0.5,
          'human',
          ns,
          now,
        ],
      );
    }
  }

  async close(): Promise<void> {
    if (this.instance) {
      this.instance.closeSync();
      this.instance = null;
    }
  }
}
