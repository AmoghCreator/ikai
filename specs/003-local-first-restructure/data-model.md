# Data Model: Local-First Restructure

**Feature**: 003-local-first-restructure  
**Date**: 2026-04-11

## Entity Definitions

### Node File (`.md` files in `nodes/`)

The canonical representation of a knowledge node. One file per node.

**Format**: YAML frontmatter + Markdown body

```markdown
---
id: "720dbba3-1d51-407b-80b7-b3bc75ebfa9b"
type: "concept"
namespace: "@alice/research"
authority: "alice"
sources:
  - ".ikai/sources/kg2rag-paper.md"
edges:
  - to: "8a3f1b2c-..."
    type: "supports"
    weight: 0.85
  - from: "c42d9e1a-..."
    type: "derived_from"
    weight: 0.7
last_confirmed_at: "2026-04-11T03:47:00Z"
created_at: "2026-04-11T03:47:00Z"
updated_at: "2026-04-11T03:47:00Z"
---

# KG-Guided Expansion

During communication and thinking processes, people often connect
one event to others as these events involve the same entities...
```

**Frontmatter fields**:

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| id | string (UUID v4) | Yes | Unique node identifier. Generated on creation. |
| type | enum | Yes | One of: concept, entity, claim, source, question, synthesis, section |
| namespace | string | Yes | Namespace this node belongs to, e.g. `@alice/research` |
| authority | string | Yes | Username of the node owner/creator |
| sources | string[] | No | Relative paths to source files in `.ikai/sources/` |
| edges | EdgeRef[] | No | Array of edge references (see below) |
| last_confirmed_at | ISO 8601 | Yes | Last time new supporting evidence arrived |
| created_at | ISO 8601 | Yes | Creation timestamp |
| updated_at | ISO 8601 | Yes | Last modification timestamp |

**EdgeRef subtype**:

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| to | string (UUID) | Conditional | Target node ID (outgoing edge). Exactly one of `to`/`from` required. |
| from | string (UUID) | Conditional | Source node ID (incoming edge). Exactly one of `to`/`from` required. |
| type | enum | Yes | One of: contradicts, supports, defines, extends, derived_from, mentions, proposes_change_to |
| weight | number | No | 0.0–1.0, default 0.5 |

**Filename**: Derived from title via slugification — lowercase, non-alphanumeric replaced with hyphens, max 80 characters. Collisions resolved with numeric suffix (`-1`, `-2`).

### Graph Index (`.ikai/graph.json`)

Derived index for fast traversal and change detection. Rebuilt from `.md` files when needed.

```typescript
interface GraphIndex {
  version: 1;
  namespace: string;
  generated_at: string;            // ISO 8601
  nodes: GraphNodeEntry[];
  edges: GraphEdgeEntry[];
}

interface GraphNodeEntry {
  id: string;                      // UUID
  title: string;
  type: NodeType;
  file: string;                    // relative path: "nodes/kg-guided-expansion.md"
  body: string;                    // full body text (for DuckDB loading and diff)
  content_hash: string;            // "sha256:<hex>" of full .md file content
  sources: string[];
  authority: string;
  last_confirmed_at: string;
  created_at: string;
  updated_at: string;
}

interface GraphEdgeEntry {
  id: string;                      // UUID — generated deterministically from (from, to, type)
  from: string;                    // node UUID
  to: string;                      // node UUID
  type: EdgeType;
  weight: number;
}
```

**Invariant**: `graph.json` can always be regenerated from scan of `nodes/*.md` files. If deleted or corrupted, `ikai lint --sync` rebuilds it.

### Namespace Config (`.ikai/config.yaml`)

Per-namespace configuration.

```yaml
namespace: "@alice/research"
remote: "prod"                     # name from ~/.ikai-data/remotes.json, or null
source_of_truth: "local"           # "local" or "remote"
created_at: "2026-04-11T10:00:00Z"
last_synced_at: null               # updated after push/pull
```

```typescript
interface NamespaceConfig {
  namespace: string;               // "@owner/name" format
  remote: string | null;           // named remote reference
  source_of_truth: 'local' | 'remote';
  created_at: string;
  last_synced_at: string | null;
}
```

### Remote Config (`~/.ikai-data/remotes.json`)

Global named remotes, shared across all namespaces.

```typescript
interface RemotesConfig {
  default: string | null;          // name of default remote
  remotes: Record<string, RemoteEntry>;
}

interface RemoteEntry {
  url: string;                     // Supabase project URL
  anon_key: string;                // Supabase anon key
}
```

File permissions: `0o600` (owner read/write only — contains credentials).

### Namespace Registry (`~/.ikai-data/namespace-registry.json`)

Global mapping of namespace names to local filesystem paths.

```typescript
interface NamespaceRegistry {
  [namespace: string]: {
    path: string;                  // absolute filesystem path
    remote: string | null;         // remote name
    created_at: string;
  };
}
```

### Raw Source (`.ikai/sources/`)

Immutable copies of ingested documents. Stored locally only — remote stores metadata.

**Local**: Full file at `.ikai/sources/<original-filename>.md`  
**Remote**: `raw_sources` table row with `filename`, `content_hash`, `storage_path` (relative), `ingested_by`, `created_at`

## Relationships

```
Namespace Directory (1)
├── .ikai/config.yaml (1)         — one config per namespace
├── .ikai/graph.json (1)          — one index per namespace
├── .ikai/sources/ (0..n)         — zero or more source files
└── nodes/ (0..n)                 — zero or more node .md files
     └── each node has edges (0..n) — edges encoded in frontmatter

~/.ikai-data/
├── remotes.json (1)              — global remote registry
├── namespace-registry.json (1)   — global namespace→path mapping
└── auth.json (1)                 — unchanged from spec 001
```

## State Transitions

### Node lifecycle

```
[New .md file created] → (ikai status: "New")
                       → (ikai push: creates in remote)
                       → (ikai lint --sync: added to graph.json)

[Existing .md edited]  → (ikai status: "Modified")
                       → (ikai push: updates remote)
                       → (ikai lint --sync: graph.json updated)

[.md file deleted]     → (ikai status: "Deleted")
                       → (ikai push: removed from remote)
                       → (ikai lint --sync: removed from graph.json)
```

### Sync lifecycle

```
[ikai init]   → creates .ikai/ + nodes/ + graph.json (empty) + config.yaml
              → registers in namespace-registry.json

[ikai push]   → reads graph.json
              → computes diff (local .md vs graph.json)
              → uploads changes to remote
              → updates graph.json content_hash values
              → updates config.yaml last_synced_at

[ikai pull]   → fetches remote nodes (updated_at > last_synced_at)
              → detects conflicts (local modified + remote changed)
              → if no conflicts: writes .md files + updates graph.json
              → if conflicts: halts with list, no changes written

[ikai clone]  → fetches all nodes from remote namespace
              → creates directory + .ikai/ + nodes/
              → writes .md files + graph.json
              → registers in namespace-registry.json
```

## Migration from Spec 001

The existing data model (Node, Edge, RawSource types in `schema/types.ts`) remains compatible. Key changes:

| Current (spec 001) | New (spec 003) | Migration |
|---------------------|----------------|-----------|
| Cloud-first writes | Local-first writes | StoreRouter changes default write target |
| `~/.ikai-data/wiki/` rendered pages | `nodes/*.md` with frontmatter | wiki/ replaced by nodes/, frontmatter adds metadata |
| `.ikai-context.yaml` mount instruction | `.ikai/config.yaml` per-namespace | mount command deprecated, init/clone replace it |
| `~/.ikai-data/config.json` (Supabase creds) | `~/.ikai-data/remotes.json` (named remotes) | Migrate existing creds to default "legacy" remote |
| DuckDB at `~/.ikai-data/graph.db` | DuckDB loads from `.ikai/graph.json` at runtime | DuckDB becomes transient query cache, not persistent |
