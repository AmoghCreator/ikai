// Shared TypeScript types matching data-model.md
// T016: packages/cli/src/schema/types.ts

export type NodeType = 'concept' | 'entity' | 'claim' | 'source' | 'question' | 'synthesis';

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
  confidence: number;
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

export type UpdateNodeInput = Partial<Pick<Node, 'title' | 'body' | 'confidence' | 'sources' | 'last_confirmed_at'>>;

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
  EDGE_NOT_FOUND: 'EDGE_NOT_FOUND',
  DUPLICATE_EDGE: 'DUPLICATE_EDGE',
  SELF_LOOP: 'SELF_LOOP',
  CONTEXT_FILE_NOT_FOUND: 'CONTEXT_FILE_NOT_FOUND',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNKNOWN: 'UNKNOWN',
} as const;

export type StoreErrorCode = (typeof STORE_ERROR_CODES)[keyof typeof STORE_ERROR_CODES];
