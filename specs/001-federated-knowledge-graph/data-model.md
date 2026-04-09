# Data Model: Federated Knowledge Graph for AI Agents (IKAI)

**Branch**: `001-federated-knowledge-graph` | **Date**: 2026-04-09

## Entities

### Node

An indivisible unit of knowledge. Every piece of information in IKAI is a node.

| Field | Type | Constraints | Description |
|-------|------|-------------|-------------|
| `id` | uuid | PK, auto-generated (v4) | Globally unique node identifier |
| `namespace` | string | NOT NULL, indexed | Authority boundary, e.g. `@alice/frontend` |
| `type` | enum | NOT NULL | One of: `concept`, `entity`, `claim`, `source`, `question`, `synthesis` |
| `title` | string | NOT NULL, max 500 chars | Short human-readable name |
| `body` | text | nullable | Markdown content / LLM summary |
| `sources` | string[] | default empty | Array of source node IDs that back this claim |
| `confidence` | float | 0.0–1.0, default 1.0 | Decays over time without new supporting sources |
| `authority` | string | NOT NULL | Owner identity (OAuth username) |
| `last_confirmed_at` | timestamptz | NOT NULL, default = created_at | Last time an incoming `supports` or `derived_from` edge was created for this node; basis for confidence decay (see FR-020) |
| `created_at` | timestamptz | NOT NULL, auto-set | ISO 8601, set on creation |
| `updated_at` | timestamptz | NOT NULL, auto-set | ISO 8601, updated on mutation |

**Indexes**: `(namespace, title)` composite for dedup pre-filter; `(namespace)` for scoped queries; `(type)` for filtered traversal; `(last_confirmed_at)` for lint stale-claim queries.

**Validation Rules** (enforced in CLI before cloud write):
- `title` must be non-empty after trimming whitespace
- `confidence` must be in range [0.0, 1.0]
- `namespace` must match pattern `@[a-z0-9_-]+/[a-z0-9_-]+`
- `sources` entries must be valid node UUIDs
- `last_confirmed_at` must be >= `created_at`

### Edge

A typed, weighted relationship between two nodes.

| Field | Type | Constraints | Description |
|-------|------|-------------|-------------|
| `id` | uuid | PK, auto-generated (v4) | Globally unique edge identifier |
| `from_node` | uuid | NOT NULL, FK → Node.id | Source node |
| `to_node` | uuid | NOT NULL, FK → Node.id | Target node |
| `type` | enum | NOT NULL | One of: `contradicts`, `supports`, `defines`, `extends`, `derived_from`, `mentions`, `proposes_change_to` |
| `weight` | float | 0.0–1.0, default 0.5 | Relationship strength |
| `authored_by` | string | NOT NULL | OAuth username of creator |
| `namespace` | string | NOT NULL, indexed | Owning namespace |
| `created_at` | timestamptz | NOT NULL, auto-set | ISO 8601 |

**Indexes**: `(from_node)`, `(to_node)`, `(namespace)`, `(from_node, to_node, type)` unique composite.

**Validation Rules** (enforced in CLI):
- `from_node` and `to_node` must reference existing nodes
- `from_node` != `to_node` (no self-loops)
- `weight` must be in range [0.0, 1.0]
- `(from_node, to_node, type)` must be unique

### Namespace Grant

| Field | Type | Constraints | Description |
|-------|------|-------------|-------------|
| `id` | uuid | PK | Grant identifier |
| `namespace` | string | NOT NULL | Namespace being granted |
| `granted_to` | string | NOT NULL | OAuth username of grantee |
| `permission` | enum | `read`, `write` | Access level |
| `granted_by` | string | NOT NULL | Namespace owner |
| `created_at` | timestamptz | NOT NULL | When granted |

### Operation Log Entry

Append-only log of every mutation. Written by the CLI on every operation.

| Field | Type | Constraints | Description |
|-------|------|-------------|-------------|
| `id` | uuid | PK | Log entry identifier |
| `operation` | string | NOT NULL | CLI command name (e.g., `add_node`, `ingest`, `remove_edge`) |
| `namespace` | string | NOT NULL | Affected namespace |
| `target_id` | uuid | nullable | Node or edge ID affected |
| `actor` | string | NOT NULL | OAuth username |
| `payload` | jsonb | nullable | Operation details (diff, arguments) |
| `created_at` | timestamptz | NOT NULL | Timestamp |

### Raw Source

Immutable source documents. Files stored in Supabase Storage; metadata in database.

| Field | Type | Constraints | Description |
|-------|------|-------------|-------------|
| `id` | uuid | PK | Source identifier |
| `namespace` | string | NOT NULL | Namespace ingested into |
| `filename` | string | NOT NULL | Original filename |
| `content_hash` | string | NOT NULL, unique | SHA-256 for dedup detection |
| `storage_path` | string | NOT NULL | Supabase Storage bucket path |
| `ingested_by` | string | NOT NULL | OAuth username |
| `created_at` | timestamptz | NOT NULL | Ingestion timestamp |

## Key Relationships

```
Node "1" -- "0..*" Edge : from_node
Node "1" -- "0..*" Edge : to_node
Node "0..*" -- "0..*" RawSource : sources[] (ID reference)
Namespace -- "0..*" Node : contains
Namespace -- "0..*" Edge : contains
Namespace -- "0..*" NamespaceGrant : grants
```

## State Transitions

### Confidence Decay Formula

```
confidence(t) = base_confidence × 0.95 ^ (days_since_last_confirmed / 30)
days_since_last_confirmed = (now - last_confirmed_at) / 86400
```

- `last_confirmed_at` is reset ONLY when an incoming `supports` or `derived_from` edge is created pointing TO this node (not on title/body edits)
- Confidence resets to `max(current_confidence, new_source_confidence)` when a new supporting source is added
- Confidence below 0.3 triggers a "stale" lint warning
- Decay is computed by the CLI's lint engine at lint time, not stored as a background job

### Proposal Lifecycle

```
OPEN → ACCEPTED | REJECTED | SUPERSEDED
```

- **OPEN**: Proposal node created with `proposes_change_to` edge — written by CLI when write to read-only namespace is intercepted
- **ACCEPTED**: CLI applies proposed change to target — proposal node `status` set to ACCEPTED, `proposes_change_to` edge **deleted** (proposal node itself is the historical record)
- **REJECTED**: CLI sets proposal node `status` to REJECTED with rejection reason in operation log, `proposes_change_to` edge **deleted**
- **SUPERSEDED**: Newer proposal created — CLI sets older proposal node `status` to SUPERSEDED, `proposes_change_to` edge deleted

### Authority Decision (CLI enforcement flow)

```
write command issued
  → CLI checks: is namespace owned by current OAuth user?
      YES → execute immediately + log
  → CLI checks: is namespace in namespace_grants with write permission?
      YES → execute, tag authored_by with writer identity + log
  → Otherwise: intercept → create proposal node in user's own namespace
                         → create proposes_change_to edge to target
                         → return "proposal created" response
```

## Supabase Schema Design

### Row-Level Security

All namespace authority enforcement happens at two levels:
1. **CLI level**: Proposal interception before the network request (fast feedback)
2. **Supabase RLS level**: Server-side enforcement as the security guarantee

Both checks are required — the CLI check for UX, the RLS check as the unforgeable security boundary.

```sql
-- Nodes readable by owner, collaborators, and subscribers
CREATE POLICY "nodes_read" ON nodes FOR SELECT
  USING (
    split_part(namespace, '/', 1) = '@' || auth.jwt()->>'preferred_username'
    OR namespace IN (
      SELECT namespace FROM namespace_grants
      WHERE granted_to = auth.jwt()->>'preferred_username'
    )
    OR namespace IN (
      SELECT namespace FROM subscriptions
      WHERE subscriber = auth.jwt()->>'preferred_username'
    )
  );

-- Nodes writable only by owner or write-granted collaborators
CREATE POLICY "nodes_write" ON nodes FOR INSERT WITH CHECK (
  split_part(namespace, '/', 1) = '@' || auth.jwt()->>'preferred_username'
  OR namespace IN (
    SELECT namespace FROM namespace_grants
    WHERE granted_to = auth.jwt()->>'preferred_username'
      AND permission = 'write'
  )
);
```

### Local DuckDB Projection

`~/.ikai-data/graph.db` mirrors a subset of the cloud schema — only rows for mounted namespaces. Schema is identical to the cloud tables. No RLS (single-user local cache).

**Tables**: `nodes`, `edges`, `operation_log`, `raw_sources` (metadata only; files stay in Supabase Storage).

**Sync flow**: `ikai sync` → CLI pulls changed rows from Supabase since last `synced_at` timestamp → upserts into local DuckDB. The CLI owns this sync logic entirely.
