import { CloudStore } from './cloud.js';
import { LocalStore } from './local.js';
import { findNamespaceRoot } from '../local/namespace-config.js';
import { readNamespaceRegistry } from '../local/namespace-registry.js';
import { join } from 'path';
import { existsSync } from 'fs';
import type {
  Node,
  Edge,
  NamespaceGrant,
  OperationLogEntry,
  RawSource,
  CreateNodeInput,
  CreateEdgeInput,
  CreateNamespaceGrantInput,
  CreateOperationLogEntryInput,
  CreateRawSourceInput,
  UpdateNodeInput,
  StoreResult,
} from '../schema/types.js';
import { STORE_ERROR_CODES } from '../schema/types.js';

/**
 * StoreRouter: when a cloud store is available, writes go to cloud first, then sync to local.
 * When cloud is null (local-only mode), reads are served from DuckDB.
 * Reads always check local first.
 */
export class StoreRouter {
  private cloud: CloudStore | null;
  private local: LocalStore;
  private _cloudReachable: boolean = false;

  constructor(cloud: CloudStore | null, local: LocalStore) {
    this.cloud = cloud;
    this.local = local;
  }

  async init(opts?: { graphJsonPath?: string }): Promise<void> {
    await this.local.connect();

    // Load all locally-registered namespaces into DuckDB.
    // If a specific path was provided (e.g. for tests), use only that.
    if (opts?.graphJsonPath) {
      await this.local.loadFromGraphJson(opts.graphJsonPath);
    } else {
      await this.loadAllLocalNamespaces();
    }

    this._cloudReachable = this.cloud ? await this.cloud.isReachable() : false;
  }

  /**
   * Load graph.json for every namespace listed in ~/.ikai-data/namespace-registry.json.
   * Also loads the CWD namespace if it exists but was not registered.
   */
  private async loadAllLocalNamespaces(): Promise<void> {
    const loaded = new Set<string>();

    // Registry-based namespaces (all machines know about)
    const registry = readNamespaceRegistry();
    for (const [, entry] of Object.entries(registry)) {
      const gjPath = join(entry.path, '.ikai', 'graph.json');
      if (existsSync(gjPath) && !loaded.has(gjPath)) {
        await this.local.loadFromGraphJson(gjPath);
        loaded.add(gjPath);
      }
    }

    // CWD namespace as fallback (covers un-registered or in-progress inits)
    const cwdRoot = findNamespaceRoot();
    if (cwdRoot) {
      const gjPath = join(cwdRoot, '.ikai', 'graph.json');
      if (existsSync(gjPath) && !loaded.has(gjPath)) {
        await this.local.loadFromGraphJson(gjPath);
      }
    }
  }

  get isOnline(): boolean {
    return this._cloudReachable;
  }

  /** Type-safe accessor — only call when _cloudReachable is true. */
  private get remote(): CloudStore {
    return this.cloud!;
  }

  private offlineError(): StoreResult<never> {
    return {
      data: null,
      error: {
        code: STORE_ERROR_CODES.OFFLINE,
        message: 'Cloud store is unreachable. Writes are not allowed in read-only mode.',
      },
    };
  }

  // ── Nodes ──────────────────────────────────────────────────────────────────

  async createNode(input: CreateNodeInput): Promise<StoreResult<Node>> {
    if (!this._cloudReachable) return this.offlineError();
    const result = await this.remote.createNode(input);
    if (result.data) {
      await this.local.upsertNode(result.data);
    }
    return result;
  }

  async getNode(id: string): Promise<StoreResult<Node>> {
    const local = await this.local.getNode(id);
    if (local.data) return local;
    if (!this._cloudReachable) return local;
    const cloud = await this.remote.getNode(id);
    if (cloud.data) {
      await this.local.upsertNode(cloud.data);
    }
    return cloud;
  }

  async resolveNodeByPrefix(prefix: string): Promise<StoreResult<Node>> {
    return this.local.resolveNodeByPrefix(prefix);
  }

  async updateNode(id: string, update: UpdateNodeInput): Promise<StoreResult<Node>> {
    if (!this._cloudReachable) return this.offlineError();
    const result = await this.remote.updateNode(id, update);
    if (result.data) {
      await this.local.updateNode(id, update);
    }
    return result;
  }

  async deleteNode(id: string): Promise<StoreResult<{ deletedCount: number }>> {
    if (!this._cloudReachable) return this.offlineError();
    const result = await this.remote.deleteNode(id);
    if (result.data) {
      await this.local.deleteNode(id);
    }
    return result;
  }

  async listNodesByNamespace(namespace: string): Promise<StoreResult<Node[]>> {
    const local = await this.local.listNodesByNamespace(namespace);
    if (local.data && local.data.length > 0) return local;
    if (!this._cloudReachable) return local;
    return this.remote.listNodesByNamespace(namespace);
  }

  async listAllNodes(): Promise<StoreResult<Node[]>> {
    const local = await this.local.listAllNodes();
    const localNodes = local.data ?? [];
    if (!this._cloudReachable) return { data: localNodes, error: null };

    const cloud = await this.remote.listAllNodes();
    const cloudNodes = cloud.data ?? [];

    // Merge: local-only nodes (not in cloud's namespace set) + all cloud nodes.
    const cloudNamespaces = new Set(cloudNodes.map((n) => n.namespace));
    const localOnly = localNodes.filter((n) => !cloudNamespaces.has(n.namespace));
    return { data: [...cloudNodes, ...localOnly], error: null };
  }

  async listNamespaces(): Promise<StoreResult<string[]>> {
    const local = await this.local.listNamespaces();
    const localNs = local.data ?? [];
    if (!this._cloudReachable) return { data: localNs, error: null };

    const cloud = await this.remote.listNamespaces();
    const cloudNs = cloud.data ?? [];
    const merged = [...new Set([...cloudNs, ...localNs])].sort();
    return { data: merged, error: null };
  }

  async findNodesByTitle(namespace: string, title: string): Promise<StoreResult<Node[]>> {
    const local = await this.local.findNodesByTitle(namespace, title);
    if (local.data && local.data.length > 0) return local;
    if (!this._cloudReachable) return { data: [], error: null };
    return this.remote.findNodesByTitle(namespace, title);
  }

  /**
   * Search nodes across all namespaces by keyword.
   * Searches local first (covers local-only namespaces from graph.json),
   * then merges cloud results when reachable. Deduplicates by node ID.
   */
  async searchNodes(query: string, limit: number = 30): Promise<StoreResult<Node[]>> {
    const local = await this.local.searchNodes(query, limit);
    const localNodes = local.data ?? [];

    if (!this._cloudReachable) return { data: localNodes, error: null };

    const cloud = await this.remote.searchNodes(query, limit);
    const cloudNodes = cloud.data ?? [];

    // Merge: cloud nodes take precedence (authoritative), then local-only nodes
    const seen = new Set(cloudNodes.map((n) => n.id));
    const localOnly = localNodes.filter((n) => !seen.has(n.id));
    const merged = [...cloudNodes, ...localOnly].slice(0, limit);
    return { data: merged, error: null };
  }

  // ── Edges ──────────────────────────────────────────────────────────────────

  async createEdge(input: CreateEdgeInput): Promise<StoreResult<Edge>> {
    if (!this._cloudReachable) return this.offlineError();
    const result = await this.remote.createEdge(input);
    if (result.data) {
      await this.local.upsertEdge(result.data);
    }
    return result;
  }

  async getEdge(id: string): Promise<StoreResult<Edge>> {
    const local = await this.local.getEdge(id);
    if (local.data) return local;
    if (!this._cloudReachable) return local;
    return this.remote.getEdge(id);
  }

  async deleteEdge(id: string): Promise<StoreResult<{ deletedCount: number }>> {
    if (!this._cloudReachable) return this.offlineError();
    const result = await this.remote.deleteEdge(id);
    if (result.data) {
      await this.local.deleteEdge(id);
    }
    return result;
  }

  async deleteNamespace(namespace: string): Promise<StoreResult<{ deletedNodes: number; deletedEdges: number }>> {
    await this.local.deleteNamespace(namespace);
    if (!this._cloudReachable) return this.offlineError();
    return this.remote.deleteNamespace(namespace);
  }

  async listEdgesFromNode(nodeId: string): Promise<StoreResult<Edge[]>> {
    return this.local.listEdgesFromNode(nodeId);
  }

  async listEdgesToNode(nodeId: string): Promise<StoreResult<Edge[]>> {
    return this.local.listEdgesToNode(nodeId);
  }

  async listEdgesByNamespace(namespace: string): Promise<StoreResult<Edge[]>> {
    return this.local.listEdgesByNamespace(namespace);
  }

  async listAllEdges(): Promise<StoreResult<Edge[]>> {
    const local = await this.local.listAllEdges();
    const localEdges = local.data ?? [];
    if (!this._cloudReachable) return { data: localEdges, error: null };

    const cloud = await this.remote.listAllEdges();
    const cloudEdges = cloud.data ?? [];

    // Mirror the node merge: include edges for local-only namespaces.
    const cloudNamespaces = new Set(cloudEdges.map((e) => e.namespace));
    const localOnly = localEdges.filter((e) => !cloudNamespaces.has(e.namespace));
    return { data: [...cloudEdges, ...localOnly], error: null };
  }

  // ── Namespace Grants ────────────────────────────────────────────────────────

  async createGrant(input: CreateNamespaceGrantInput): Promise<StoreResult<NamespaceGrant>> {
    if (!this._cloudReachable) return this.offlineError();
    return this.remote.createGrant(input);
  }

  async deleteGrant(
    namespace: string,
    grantedTo: string,
  ): Promise<StoreResult<{ deletedCount: number }>> {
    if (!this._cloudReachable) return this.offlineError();
    return this.remote.deleteGrant(namespace, grantedTo);
  }

  async listGrantsForNamespace(namespace: string): Promise<StoreResult<NamespaceGrant[]>> {
    if (!this._cloudReachable) return { data: [], error: null };
    return this.remote.listGrantsForNamespace(namespace);
  }

  async getGrantsForUser(username: string): Promise<StoreResult<NamespaceGrant[]>> {
    if (!this._cloudReachable) return { data: [], error: null };
    return this.remote.getGrantsForUser(username);
  }

  // ── Operation Log ──────────────────────────────────────────────────────────

  async appendLog(
    input: CreateOperationLogEntryInput,
  ): Promise<StoreResult<OperationLogEntry>> {
    // Always write to local; also write to cloud when available
    const localResult = await this.local.appendLog(input);
    if (this._cloudReachable) {
      await this.remote.appendLog(input);
    }
    return localResult;
  }

  // ── Raw Sources ────────────────────────────────────────────────────────────

  async createRawSource(input: CreateRawSourceInput): Promise<StoreResult<RawSource>> {
    if (!this._cloudReachable) return this.offlineError();
    const result = await this.remote.createRawSource(input);
    if (result.data) {
      await this.local.createRawSource(input);
    }
    return result;
  }

  async getRawSourceByHash(contentHash: string): Promise<StoreResult<RawSource | null>> {
    const local = await this.local.getRawSourceByHash(contentHash);
    if (local.data) return local;
    if (!this._cloudReachable) return { data: null, error: null };
    return this.remote.getRawSourceByHash(contentHash);
  }

  async close(): Promise<void> {
    await this.local.close();
  }
}
