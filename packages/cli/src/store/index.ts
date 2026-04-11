import { CloudStore } from './cloud.js';
import { LocalStore } from './local.js';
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
 * StoreRouter: writes go to cloud first, then sync to local.
 * Reads check local first.
 * If cloud unreachable, returns read-only mode error on writes.
 */
export class StoreRouter {
  private cloud: CloudStore;
  private local: LocalStore;
  private _cloudReachable: boolean = true;

  constructor(cloud: CloudStore, local: LocalStore) {
    this.cloud = cloud;
    this.local = local;
  }

  async init(): Promise<void> {
    await this.local.connect();
    this._cloudReachable = await this.cloud.isReachable();
  }

  get isOnline(): boolean {
    return this._cloudReachable;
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
    const result = await this.cloud.createNode(input);
    if (result.data) {
      await this.local.upsertNode(result.data);
    }
    return result;
  }

  async getNode(id: string): Promise<StoreResult<Node>> {
    const local = await this.local.getNode(id);
    if (local.data) return local;
    if (!this._cloudReachable) return local;
    const cloud = await this.cloud.getNode(id);
    if (cloud.data) {
      await this.local.upsertNode(cloud.data);
    }
    return cloud;
  }

  async updateNode(id: string, update: UpdateNodeInput): Promise<StoreResult<Node>> {
    if (!this._cloudReachable) return this.offlineError();
    const result = await this.cloud.updateNode(id, update);
    if (result.data) {
      await this.local.updateNode(id, update);
    }
    return result;
  }

  async deleteNode(id: string): Promise<StoreResult<{ deletedCount: number }>> {
    if (!this._cloudReachable) return this.offlineError();
    const result = await this.cloud.deleteNode(id);
    if (result.data) {
      await this.local.deleteNode(id);
    }
    return result;
  }

  async listNodesByNamespace(namespace: string): Promise<StoreResult<Node[]>> {
    const local = await this.local.listNodesByNamespace(namespace);
    if (local.data && local.data.length > 0) return local;
    if (!this._cloudReachable) return local;
    return this.cloud.listNodesByNamespace(namespace);
  }

  async listAllNodes(): Promise<StoreResult<Node[]>> {
    if (this._cloudReachable) {
      return this.cloud.listAllNodes();
    }
    return this.local.listAllNodes();
  }

  async listNamespaces(): Promise<StoreResult<string[]>> {
    if (this._cloudReachable) {
      return this.cloud.listNamespaces();
    }
    return this.local.listNamespaces();
  }

  async findNodesByTitle(namespace: string, title: string): Promise<StoreResult<Node[]>> {
    const local = await this.local.findNodesByTitle(namespace, title);
    if (local.data && local.data.length > 0) return local;
    if (!this._cloudReachable) return { data: [], error: null };
    return this.cloud.findNodesByTitle(namespace, title);
  }

  /**
   * Search nodes across all namespaces by keyword.
   * Always goes to cloud (authoritative, cross-namespace).
   * Falls back to the local DuckDB projection if cloud is offline — note: the
   * local cache may only contain the namespaces this machine has previously
   * accessed, so offline results may be incomplete.
   */
  async searchNodes(query: string, limit: number = 30): Promise<StoreResult<Node[]>> {
    if (this._cloudReachable) {
      return this.cloud.searchNodes(query, limit);
    }
    return this.local.searchNodes(query, limit);
  }

  // ── Edges ──────────────────────────────────────────────────────────────────

  async createEdge(input: CreateEdgeInput): Promise<StoreResult<Edge>> {
    if (!this._cloudReachable) return this.offlineError();
    const result = await this.cloud.createEdge(input);
    if (result.data) {
      await this.local.upsertEdge(result.data);
    }
    return result;
  }

  async getEdge(id: string): Promise<StoreResult<Edge>> {
    const local = await this.local.getEdge(id);
    if (local.data) return local;
    if (!this._cloudReachable) return local;
    return this.cloud.getEdge(id);
  }

  async deleteEdge(id: string): Promise<StoreResult<{ deletedCount: number }>> {
    if (!this._cloudReachable) return this.offlineError();
    const result = await this.cloud.deleteEdge(id);
    if (result.data) {
      await this.local.deleteEdge(id);
    }
    return result;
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
    if (this._cloudReachable) {
      return this.cloud.listAllEdges();
    }
    return this.local.listAllEdges();
  }

  // ── Namespace Grants ────────────────────────────────────────────────────────

  async createGrant(input: CreateNamespaceGrantInput): Promise<StoreResult<NamespaceGrant>> {
    if (!this._cloudReachable) return this.offlineError();
    return this.cloud.createGrant(input);
  }

  async deleteGrant(
    namespace: string,
    grantedTo: string,
  ): Promise<StoreResult<{ deletedCount: number }>> {
    if (!this._cloudReachable) return this.offlineError();
    return this.cloud.deleteGrant(namespace, grantedTo);
  }

  async listGrantsForNamespace(namespace: string): Promise<StoreResult<NamespaceGrant[]>> {
    if (!this._cloudReachable) return { data: [], error: null };
    return this.cloud.listGrantsForNamespace(namespace);
  }

  async getGrantsForUser(username: string): Promise<StoreResult<NamespaceGrant[]>> {
    if (!this._cloudReachable) return { data: [], error: null };
    return this.cloud.getGrantsForUser(username);
  }

  // ── Operation Log ──────────────────────────────────────────────────────────

  async appendLog(
    input: CreateOperationLogEntryInput,
  ): Promise<StoreResult<OperationLogEntry>> {
    // Always write to local; also write to cloud when available
    const localResult = await this.local.appendLog(input);
    if (this._cloudReachable) {
      await this.cloud.appendLog(input);
    }
    return localResult;
  }

  // ── Raw Sources ────────────────────────────────────────────────────────────

  async createRawSource(input: CreateRawSourceInput): Promise<StoreResult<RawSource>> {
    if (!this._cloudReachable) return this.offlineError();
    const result = await this.cloud.createRawSource(input);
    if (result.data) {
      await this.local.createRawSource(input);
    }
    return result;
  }

  async getRawSourceByHash(contentHash: string): Promise<StoreResult<RawSource | null>> {
    const local = await this.local.getRawSourceByHash(contentHash);
    if (local.data) return local;
    if (!this._cloudReachable) return { data: null, error: null };
    return this.cloud.getRawSourceByHash(contentHash);
  }

  async close(): Promise<void> {
    await this.local.close();
  }
}
