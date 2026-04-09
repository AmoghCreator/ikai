# CLI Contract: `ikai` Command Reference

**Branch**: `001-federated-knowledge-graph` | **Date**: 2026-04-09

All commands support `--json` flag for machine-readable output (JSON to stdout). Default output is human-readable.

## Ingest & Mutation

### `ikai ingest <source-path> --namespace <ns> --extracted <json-path | ->`

Ingest a raw source document. The LLM agent reads the source and writes a structured extraction file; the CLI handles dedup, graph diff, CRUD, render, index, and log.

**Extraction Input Schema** (`--extracted <path>` or `-` for stdin):
```json
{
  "source_path": "string (local file path, for raw source storage)",
  "proposed_nodes": [
    {
      "title": "string",
      "type": "concept | entity | claim | source | question | synthesis",
      "body": "string (markdown)",
      "confidence": 0.9
    }
  ],
  "proposed_edges": [
    {
      "from_title": "string (matches a proposed_node title or existing node title)",
      "to_title": "string",
      "type": "contradicts | supports | defines | extends | derived_from | mentions | proposes_change_to",
      "weight": 0.5
    }
  ]
}
```

**Output** (`--json`):
```json
{
  "status": "ok",
  "source_id": "uuid",
  "nodes_created": 5,
  "nodes_updated": 2,
  "edges_created": 8,
  "wiki_pages_rendered": 7,
  "dedup_candidates": [
    { "existing_id": "uuid", "existing_title": "string", "action": "merged | created_new" }
  ]
}
```

**Errors**: `OFFLINE` (cloud unreachable), `AUTH_REQUIRED`, `NAMESPACE_DENIED` (no write access).

---

### `ikai add node --title <title> --type <type> --namespace <ns> [--body <md>]`

Create a single node.

**Output** (`--json`):
```json
{
  "status": "ok",
  "node": { "id": "uuid", "namespace": "string", "type": "string", "title": "string" }
}
```

---

### `ikai add edge --from <id> --to <id> --type <type> [--weight <float>]`

Create a single edge.

**Output** (`--json`):
```json
{
  "status": "ok",
  "edge": { "id": "uuid", "from": "uuid", "to": "uuid", "type": "string" }
}
```

**Errors**: `NODE_NOT_FOUND`, `DUPLICATE_EDGE`, `SELF_LOOP`.

---

### `ikai update node <id> [--title <title>] [--body <md>] [--confidence <float>]`

Update an existing node's mutable fields.

**Output** (`--json`):
```json
{
  "status": "ok",
  "node": { "id": "uuid", "updated_at": "datetime" }
}
```

---

### `ikai remove node <id>` / `ikai remove edge <id>`

Remove a node or edge. Removing a node also removes all connected edges.

**Output** (`--json`):
```json
{
  "status": "ok",
  "removed": { "type": "node | edge", "id": "uuid", "cascade_removed_edges": 3 }
}
```

---

## Traversal & Context Assembly

### `ikai traverse <node-id> --algo <algo> [--depth <n>] [--direction inbound|outbound|both] [--k <n>]`

Run a named traversal algorithm from a node.

**Algorithms**: `bfs`, `dfs`, `khop`, `shortest-path` (requires `--from` and `--to`).

**Output** (`--json`):
```json
{
  "status": "ok",
  "algorithm": "bfs",
  "origin": "uuid",
  "depth": 3,
  "nodes": [
    { "id": "uuid", "title": "string", "type": "string", "namespace": "string", "hop": 1 }
  ],
  "edges": [
    { "id": "uuid", "from": "uuid", "to": "uuid", "type": "string" }
  ],
  "total_nodes": 15,
  "total_edges": 22
}
```

---

### `ikai parents <node-id>` / `ikai children <node-id>`

Follow parent (incoming) or child (outgoing) edges.

**Output** (`--json`):
```json
{
  "status": "ok",
  "origin": "uuid",
  "direction": "parents | children",
  "results": [
    { "node": { "id": "uuid", "title": "string", "type": "string" }, "edge_type": "string" }
  ]
}
```

---

### `ikai tree <node-id> --depth <n>`

Bounded hierarchy for LLM prompt context.

---

### `ikai hubs --namespace <ns>`

Top nodes by PageRank / degree centrality.

**Output** (`--json`):
```json
{
  "status": "ok",
  "namespace": "string",
  "hubs": [
    { "id": "uuid", "title": "string", "score": 0.85, "in_degree": 12, "out_degree": 8 }
  ]
}
```

---

### `ikai context <node-id> [--max-nodes <n>]`

Optimal node set for LLM prompt assembly (combines hub detection + k-hop). `--max-nodes` defaults to 20; agent passes its own context window budget via this flag. Returns the highest-scoring hub-weighted nodes up to the limit.

---

### `ikai explain <node-id>`

Summary + provenance + top neighbors for a single node.

---

## Maintenance

### `ikai lint [--suggest] [--namespace <ns>]`

Health-check the graph.

**Output** (`--json`):
```json
{
  "status": "ok",
  "issues": [
    { "type": "orphan", "node_id": "uuid", "title": "string", "suggestion": "string" },
    { "type": "stale", "node_id": "uuid", "confidence": 0.25, "days_since_update": 120 },
    { "type": "cycle", "nodes": ["uuid", "uuid", "uuid"], "severity": "critical" },
    { "type": "contradiction", "edge_id": "uuid", "from": "uuid", "to": "uuid" },
    { "type": "missing_backlink", "from": "uuid", "to": "uuid", "suggested_type": "string" }
  ],
  "summary": { "orphans": 3, "stale": 5, "cycles": 1, "contradictions": 2, "missing_backlinks": 4 }
}
```

---

### `ikai render <node-id> | --all`

Regenerate wiki pages from graph state.

---

## Federation

### `ikai publish <namespace> [--registry <name>]`

Publish a namespace to a registry.

### `ikai subscribe <namespace>`

Subscribe to a remote namespace.

### `ikai sync`

Pull updates from all subscribed namespaces. Authority-aware merge.

**Output** (`--json`):
```json
{
  "status": "ok",
  "synced_namespaces": [
    {
      "namespace": "string",
      "nodes_added": 3,
      "nodes_updated": 1,
      "edges_added": 5,
      "proposals_created": 1
    }
  ]
}
```

### `ikai propose edge --from <id> --to <federated-id>`

Safe cross-namespace edge proposal.

---

### `ikai propose accept <proposal-id>`

Apply the proposed change to the target namespace (requires write authority at accept time), set proposal node `status = ACCEPTED`, delete the `proposes_change_to` edge.

**Output** (`--json`):
```json
{
  "status": "ok",
  "proposal_id": "uuid",
  "action": "accepted",
  "applied_node_id": "uuid",
  "deleted_edge_id": "uuid"
}
```

**Errors**: `AUTH_REQUIRED`, `NAMESPACE_DENIED` (still no write authority), `NODE_NOT_FOUND`.

---

### `ikai propose reject <proposal-id> [--reason <text>]`

Set proposal node `status = REJECTED`, record reason in operation log, delete the `proposes_change_to` edge.

**Output** (`--json`):
```json
{
  "status": "ok",
  "proposal_id": "uuid",
  "action": "rejected",
  "reason": "string",
  "deleted_edge_id": "uuid"
}
```

---

## Namespace Management

### `ikai grant <namespace> --to <username> --permission read|write`

Grant a user read or write access to a namespace you own.

**Output** (`--json`):
```json
{
  "status": "ok",
  "grant": {
    "namespace": "string",
    "granted_to": "string",
    "permission": "read | write",
    "granted_by": "string"
  }
}
```

**Errors**: `AUTH_REQUIRED`, `NAMESPACE_DENIED` (not the namespace owner).

---

### `ikai revoke <namespace> --from <username>`

Revoke all permissions for a user on a namespace you own.

**Output** (`--json`):
```json
{
  "status": "ok",
  "revoked": { "namespace": "string", "username": "string" }
}
```

---

## Graph Export

### `ikai graph --namespace <ns> [--filter-type <node-type>] [--search <query>]`

Return the full node and edge set for a namespace, for visualization. Used by the VS Code extension and graph panel polling.

**Output** (`--json`):
```json
{
  "status": "ok",
  "namespace": "string",
  "nodes": [
    { "id": "uuid", "title": "string", "type": "string", "namespace": "string", "confidence": 0.85, "body": "string" }
  ],
  "edges": [
    { "id": "uuid", "from": "uuid", "to": "uuid", "type": "string", "weight": 0.5 }
  ],
  "total_nodes": 42,
  "total_edges": 87
}
```

---

## Context Mounting

### `ikai mount [--context <yaml-path>]`

Pull namespaces listed in the nearest `.ikai-context.yaml` from Supabase into the local DuckDB projection.

**Output** (`--json`):
```json
{
  "status": "ok",
  "mounted": [
    { "namespace": "string", "nodes_pulled": 120, "readonly": true }
  ]
}
```

**Errors**: `OFFLINE`, `AUTH_REQUIRED`, `CONTEXT_FILE_NOT_FOUND`.

### `ikai auth login`

Initiate OAuth flow (opens browser for GitHub/Google).

### `ikai auth status`

Show current authenticated user and namespace root.

**Output** (`--json`):
```json
{
  "authenticated": true,
  "provider": "github",
  "username": "alice",
  "namespace_root": "@alice",
  "namespaces_owned": ["@alice/frontend", "@alice/research"]
}
```

### `ikai auth logout`

Clear local auth tokens.
