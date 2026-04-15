import { createClient, SupabaseClient } from '@supabase/supabase-js';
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

function mapError(error: unknown): { code: string; message: string } {
  if (error && typeof error === 'object' && 'message' in error) {
    const msg = String((error as { message: unknown }).message);
    if (msg.includes('JWT') || msg.includes('auth')) {
      return { code: STORE_ERROR_CODES.AUTH_REQUIRED, message: msg };
    }
    if (msg.includes('violates row-level security') || msg.includes('permission denied')) {
      return { code: STORE_ERROR_CODES.NAMESPACE_DENIED, message: msg };
    }
    if (msg.includes('duplicate key') || msg.includes('unique constraint')) {
      return { code: STORE_ERROR_CODES.DUPLICATE_EDGE, message: msg };
    }
    return { code: STORE_ERROR_CODES.UNKNOWN, message: msg };
  }
  return { code: STORE_ERROR_CODES.UNKNOWN, message: String(error) };
}

export class CloudStore {
  private client: SupabaseClient;

  constructor(supabaseUrl: string, supabaseKey: string, accessToken?: string) {
    this.client = createClient(supabaseUrl, supabaseKey, {
      global: {
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      },
    });
  }

  setSession(_accessToken: string): void {
    // No-op: access token is set at construction time via global.headers
  }

  // ── Nodes ──────────────────────────────────────────────────────────────────

  async createNode(input: CreateNodeInput): Promise<StoreResult<Node>> {
    const { data, error } = await this.client.from('nodes').insert(input).select().single();
    if (error) return { data: null, error: mapError(error) };
    return { data: data as Node, error: null };
  }

  async getNode(id: string): Promise<StoreResult<Node>> {
    const { data, error } = await this.client.from('nodes').select('*').eq('id', id).single();
    if (error) {
      if (error.code === 'PGRST116') return { data: null, error: { code: STORE_ERROR_CODES.NODE_NOT_FOUND, message: `Node ${id} not found` } };
      return { data: null, error: mapError(error) };
    }
    return { data: data as Node, error: null };
  }

  async updateNode(id: string, update: UpdateNodeInput): Promise<StoreResult<Node>> {
    const { data, error } = await this.client
      .from('nodes')
      .update(update)
      .eq('id', id)
      .select()
      .single();
    if (error) return { data: null, error: mapError(error) };
    return { data: data as Node, error: null };
  }

  async deleteNode(id: string): Promise<StoreResult<{ deletedCount: number }>> {
    const { error, count } = await this.client.from('nodes').delete({ count: 'exact' }).eq('id', id);
    if (error) return { data: null, error: mapError(error) };
    return { data: { deletedCount: count ?? 0 }, error: null };
  }

  async listNodesByNamespace(namespace: string): Promise<StoreResult<Node[]>> {
    const { data, error } = await this.client
      .from('nodes')
      .select('*')
      .eq('namespace', namespace)
      .order('created_at', { ascending: false });
    if (error) return { data: null, error: mapError(error) };
    return { data: (data ?? []) as Node[], error: null };
  }

  async listAllNodes(): Promise<StoreResult<Node[]>> {
    const { data, error } = await this.client
      .from('nodes')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) return { data: null, error: mapError(error) };
    return { data: (data ?? []) as Node[], error: null };
  }

  async listNamespaces(): Promise<StoreResult<string[]>> {
    const { data, error } = await this.client
      .from('nodes')
      .select('namespace');
    if (error) return { data: null, error: mapError(error) };
    const namespaces = [...new Set((data ?? []).map((r: { namespace: string }) => r.namespace))].sort();
    return { data: namespaces, error: null };
  }

  async findNodesByTitle(namespace: string, title: string): Promise<StoreResult<Node[]>> {
    const { data, error } = await this.client
      .from('nodes')
      .select('*')
      .eq('namespace', namespace)
      .ilike('title', `%${title}%`)
      .limit(20);
    if (error) return { data: null, error: mapError(error) };
    return { data: (data ?? []) as Node[], error: null };
  }

  /**
   * Search nodes across ALL namespaces by token-based keyword match on title and body.
   * The query is split into individual tokens; a node matches if ANY token appears in its
   * title or body. Results are ranked client-side by match density (title hits weighted 2,
   * body hits weighted 1) then by total matching token count.
   */
  async searchNodes(query: string, limit: number = 30): Promise<StoreResult<Node[]>> {
    const tokens = query
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);

    if (tokens.length === 0) return { data: [], error: null };

    // Build a compound OR filter: title or body matches ANY token
    // Supabase .or() accepts comma-separated filter expressions
    const filterParts = tokens.flatMap((t) => [
      `title.ilike.%${t}%`,
      `body.ilike.%${t}%`,
    ]);

    const { data, error } = await this.client
      .from('nodes')
      .select('*')
      .or(filterParts.join(','))
      .limit(limit);

    if (error) return { data: null, error: mapError(error) };

    const rows = (data ?? []) as Node[];
    const q = query.toLowerCase().replace(/[^a-z0-9\s]/g, ' ');
    const tokenSet = new Set(q.split(/\s+/).filter(Boolean));

    // Score each row: +2 per token matching title, +1 per token matching body
    rows.sort((a, b) => {
      const score = (n: Node) => {
        let s = 0;
        for (const t of tokenSet) {
          if (n.title.toLowerCase().includes(t)) s += 2;
          if ((n.body ?? '').toLowerCase().includes(t)) s += 1;
        }
        return s;
      };
      return score(b) - score(a);
    });

    return { data: rows, error: null };
  }

  // ── Edges ──────────────────────────────────────────────────────────────────

  async createEdge(input: CreateEdgeInput): Promise<StoreResult<Edge>> {
    const { data, error } = await this.client.from('edges').insert(input).select().single();
    if (error) return { data: null, error: mapError(error) };
    return { data: data as Edge, error: null };
  }

  async getEdge(id: string): Promise<StoreResult<Edge>> {
    const { data, error } = await this.client.from('edges').select('*').eq('id', id).single();
    if (error) return { data: null, error: { code: STORE_ERROR_CODES.EDGE_NOT_FOUND, message: `Edge ${id} not found` } };
    return { data: data as Edge, error: null };
  }

  async deleteEdge(id: string): Promise<StoreResult<{ deletedCount: number }>> {
    const { error, count } = await this.client.from('edges').delete({ count: 'exact' }).eq('id', id);
    if (error) return { data: null, error: mapError(error) };
    return { data: { deletedCount: count ?? 0 }, error: null };
  }

  async deleteNamespace(namespace: string): Promise<StoreResult<{ deletedNodes: number; deletedEdges: number }>> {
    const { error: edgesError, count: edgesCount } = await this.client
      .from('edges').delete({ count: 'exact' }).eq('namespace', namespace);
    if (edgesError) return { data: null, error: mapError(edgesError) };
    const { error: nodesError, count: nodesCount } = await this.client
      .from('nodes').delete({ count: 'exact' }).eq('namespace', namespace);
    if (nodesError) return { data: null, error: mapError(nodesError) };
    return { data: { deletedNodes: nodesCount ?? 0, deletedEdges: edgesCount ?? 0 }, error: null };
  }

  async listEdgesFromNode(nodeId: string): Promise<StoreResult<Edge[]>> {
    const { data, error } = await this.client.from('edges').select('*').eq('from_node', nodeId);
    if (error) return { data: null, error: mapError(error) };
    return { data: (data ?? []) as Edge[], error: null };
  }

  async listEdgesToNode(nodeId: string): Promise<StoreResult<Edge[]>> {
    const { data, error } = await this.client.from('edges').select('*').eq('to_node', nodeId);
    if (error) return { data: null, error: mapError(error) };
    return { data: (data ?? []) as Edge[], error: null };
  }

  async listEdgesByNamespace(namespace: string): Promise<StoreResult<Edge[]>> {
    const { data, error } = await this.client.from('edges').select('*').eq('namespace', namespace);
    if (error) return { data: null, error: mapError(error) };
    return { data: (data ?? []) as Edge[], error: null };
  }

  async listAllEdges(): Promise<StoreResult<Edge[]>> {
    const { data, error } = await this.client.from('edges').select('*');
    if (error) return { data: null, error: mapError(error) };
    return { data: (data ?? []) as Edge[], error: null };
  }

  // ── Namespace Grants ────────────────────────────────────────────────────────

  async createGrant(input: CreateNamespaceGrantInput): Promise<StoreResult<NamespaceGrant>> {
    const { data, error } = await this.client
      .from('namespace_grants')
      .insert(input)
      .select()
      .single();
    if (error) return { data: null, error: mapError(error) };
    return { data: data as NamespaceGrant, error: null };
  }

  async deleteGrant(namespace: string, grantedTo: string): Promise<StoreResult<{ deletedCount: number }>> {
    const { error, count } = await this.client
      .from('namespace_grants')
      .delete({ count: 'exact' })
      .eq('namespace', namespace)
      .eq('granted_to', grantedTo);
    if (error) return { data: null, error: mapError(error) };
    return { data: { deletedCount: count ?? 0 }, error: null };
  }

  async listGrantsForNamespace(namespace: string): Promise<StoreResult<NamespaceGrant[]>> {
    const { data, error } = await this.client
      .from('namespace_grants')
      .select('*')
      .eq('namespace', namespace);
    if (error) return { data: null, error: mapError(error) };
    return { data: (data ?? []) as NamespaceGrant[], error: null };
  }

  async getGrantsForUser(username: string): Promise<StoreResult<NamespaceGrant[]>> {
    const { data, error } = await this.client
      .from('namespace_grants')
      .select('*')
      .eq('granted_to', username);
    if (error) return { data: null, error: mapError(error) };
    return { data: (data ?? []) as NamespaceGrant[], error: null };
  }

  // ── Operation Log ──────────────────────────────────────────────────────────

  async appendLog(input: CreateOperationLogEntryInput): Promise<StoreResult<OperationLogEntry>> {
    const { data, error } = await this.client
      .from('operation_log')
      .insert(input)
      .select()
      .single();
    if (error) return { data: null, error: mapError(error) };
    return { data: data as OperationLogEntry, error: null };
  }

  // ── Raw Sources ────────────────────────────────────────────────────────────

  async createRawSource(input: CreateRawSourceInput): Promise<StoreResult<RawSource>> {
    const { data, error } = await this.client
      .from('raw_sources')
      .insert(input)
      .select()
      .single();
    if (error) return { data: null, error: mapError(error) };
    return { data: data as RawSource, error: null };
  }

  async getRawSourceByHash(contentHash: string): Promise<StoreResult<RawSource | null>> {
    const { data, error } = await this.client
      .from('raw_sources')
      .select('*')
      .eq('content_hash', contentHash)
      .maybeSingle();
    if (error) return { data: null, error: mapError(error) };
    return { data: data as RawSource | null, error: null };
  }

  // ── Health check ───────────────────────────────────────────────────────────

  async isReachable(): Promise<boolean> {
    try {
      const timeout = new Promise<false>((resolve) => setTimeout(() => resolve(false), 3000));
      const probe = this.client.from('nodes').select('id').limit(1).then(({ error }) => !error, () => false);
      return await Promise.race([probe, timeout]);
    } catch {
      return false;
    }
  }
}
