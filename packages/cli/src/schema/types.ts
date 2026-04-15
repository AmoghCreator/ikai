// Shared TypeScript types matching data-model.md
// T016: packages/cli/src/schema/types.ts

export type NodeType = 'concept' | 'entity' | 'claim' | 'source' | 'question' | 'synthesis' | 'section';

export type EdgeType =
  | 'contradicts'
  | 'supports'
  | 'defines'
  | 'extends'
  | 'derived_from'
  | 'mentions'
  | 'proposes_change_to';

export type Permission = 'read' | 'write';

export interface Node {
  id: string;
  namespace: string;
  type: NodeType;
  title: string;
  body?: string | null;
  sources: string[];
  authority: string;
  last_confirmed_at: string; // ISO 8601 timestamptz — FR-001
  created_at: string;
  updated_at: string;
}

export interface Edge {
  id: string;
  from_node: string;
  to_node: string;
  type: EdgeType;
  weight: number;
  authored_by: string;
  namespace: string;
  created_at: string;
}

export interface NamespaceGrant {
  id: string;
  namespace: string;
  granted_to: string;
  permission: Permission;
  granted_by: string;
  created_at: string;
}

export interface OperationLogEntry {
  id: string;
  operation: string;
  namespace: string;
  target_id?: string | null;
  actor: string;
  payload?: Record<string, unknown> | null;
  created_at: string;
}

export interface RawSource {
  id: string;
  namespace: string;
  filename: string;
  content_hash: string;
  storage_path: string;
  ingested_by: string;
  created_at: string;
}

export interface Subscription {
  id: string;
  namespace: string;
  subscriber: string;
  synced_at?: string | null;
  created_at: string;
}

// Input types for creation (omit auto-generated fields)
export type CreateNodeInput = Omit<Node, 'id' | 'created_at' | 'updated_at'>;
export type CreateEdgeInput = Omit<Edge, 'id' | 'created_at'>;
export type CreateNamespaceGrantInput = Omit<NamespaceGrant, 'id' | 'created_at'>;
export type CreateOperationLogEntryInput = Omit<OperationLogEntry, 'id' | 'created_at'>;
export type CreateRawSourceInput = Omit<RawSource, 'id' | 'created_at'>;

export type UpdateNodeInput = Partial<Pick<Node, 'title' | 'body' | 'sources' | 'last_confirmed_at'>>;

// Authority tiers
export type AuthorityTier = 'OWNER' | 'COLLABORATOR' | 'READ_ONLY' | 'DENIED';

// Store result types
export interface StoreResult<T> {
  data: T | null;
  error: StoreError | null;
}

export interface StoreError {
  code: string;
  message: string;
}

export const STORE_ERROR_CODES = {
  OFFLINE: 'OFFLINE',
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  NAMESPACE_DENIED: 'NAMESPACE_DENIED',
  NODE_NOT_FOUND: 'NODE_NOT_FOUND',
  AMBIGUOUS_PREFIX: 'AMBIGUOUS_PREFIX',
  EDGE_NOT_FOUND: 'EDGE_NOT_FOUND',
  DUPLICATE_EDGE: 'DUPLICATE_EDGE',
  SELF_LOOP: 'SELF_LOOP',
  CONTEXT_FILE_NOT_FOUND: 'CONTEXT_FILE_NOT_FOUND',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNKNOWN: 'UNKNOWN',
} as const;

export type StoreErrorCode = (typeof STORE_ERROR_CODES)[keyof typeof STORE_ERROR_CODES];

// ── Local-first types (spec 003) ──────────────────────────────────────────────

/** Edge reference stored in a node file's YAML frontmatter */
export interface EdgeRef {
  to?: string;   // target node UUID (outgoing) — exactly one of to/from required
  from?: string; // source node UUID (incoming) — exactly one of to/from required
  type: EdgeType;
  weight?: number; // 0.0–1.0, default 0.5
}

/** A single node .md file parsed into structured data */
export interface NodeFile {
  id: string;
  type: NodeType;
  namespace: string;
  authority: string;
  sources: string[];
  edges: EdgeRef[];
  last_confirmed_at: string;
  created_at: string;
  updated_at: string;
  title: string;       // derived from first H1 or frontmatter
  body: string;        // markdown body below frontmatter
  filePath: string;    // absolute path to the .md file
}

/** A node entry in graph.json */
export interface GraphNodeEntry {
  id: string;
  title: string;
  type: NodeType;
  file: string;         // relative path: "nodes/kg-guided-expansion.md"
  body: string;
  content_hash: string; // "sha256:<hex>"
  sources: string[];
  authority: string;
  last_confirmed_at: string;
  created_at: string;
  updated_at: string;
}

/** An edge entry in graph.json */
export interface GraphEdgeEntry {
  id: string;
  from: string;  // node UUID
  to: string;    // node UUID
  type: EdgeType;
  weight: number;
}

/** The full graph.json schema */
export interface GraphIndex {
  version: 1;
  namespace: string;
  generated_at: string;
  nodes: GraphNodeEntry[];
  edges: GraphEdgeEntry[];
}

/** Per-namespace .ikai/config.yaml */
export interface NamespaceConfig {
  namespace: string;
  remote: string | null;
  source_of_truth: 'local' | 'remote';
  created_at: string;
  last_synced_at: string | null;
}

/** A single remote entry */
export interface RemoteEntry {
  url: string;
  anon_key: string;
}

/** Global ~/.ikai-data/remotes.json */
export interface RemotesConfig {
  default: string | null;
  remotes: Record<string, RemoteEntry>;
}

/** Global ~/.ikai-data/namespace-registry.json */
export interface NamespaceRegistryEntry {
  path: string;
  remote: string | null;
  created_at: string;
}

export type NamespaceRegistry = Record<string, NamespaceRegistryEntry>;
