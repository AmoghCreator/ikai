# Research: Local-First Restructure

**Feature**: 003-local-first-restructure  
**Date**: 2026-04-11

## R1: YAML Frontmatter Parsing Library

**Decision**: `gray-matter` v4.0.3

**Rationale**:
- 4.8M weekly downloads, MIT license, built-in TypeScript declarations
- Single API for both parse and stringify: `matter(string)` → `{ data, content }`, `matter.stringify(content, data)` → string with frontmatter
- Built on `js-yaml` internally — no separate js-yaml dependency needed
- `matter.read(filepath)` for sync file reads, `matter.test(string)` to check if frontmatter exists
- 4 dependencies (js-yaml, section-matter, strip-bom-string, kind-of) — lightweight

**Alternatives considered**:
- `js-yaml` directly: Would need manual `---` delimiter splitting for frontmatter. gray-matter handles this correctly including edge cases (empty frontmatter, BOM, etc.)
- `yaml` (v2): Newer YAML 1.2 parser, but no frontmatter handling — would still need manual splitting
- Custom regex parser: Fragile, fails on edge cases (multiline strings, nested objects in frontmatter)

## R2: graph.json Schema Design

**Decision**: Flat arrays of node summaries + edges with content hash for change detection

**Rationale**:
- `graph.json` is a derived index, not the source of truth — `.md` files are canonical
- Must be fast to load for traversal (BFS, DFS, shortest-path) without parsing every `.md` file
- Must support diffing: detect when `.md` files have changed vs what `graph.json` records
- Content hash (SHA-256 of `frontmatter + body`) enables O(1) change detection per node

**Schema**:
```json
{
  "version": 1,
  "namespace": "@alice/research",
  "generated_at": "2026-04-11T10:00:00Z",
  "nodes": [
    {
      "id": "uuid",
      "title": "KG-Guided Expansion",
      "type": "concept",
      "file": "nodes/kg-guided-expansion.md",
      "content_hash": "sha256:abc123...",
      "created_at": "...",
      "updated_at": "..."
    }
  ],
  "edges": [
    {
      "id": "uuid",
      "from": "node-uuid-1",
      "to": "node-uuid-2",
      "type": "supports",
      "weight": 0.85
    }
  ]
}
```

**Alternatives considered**:
- SQLite/DuckDB as the local index: Works for query but not human-inspectable, not diffable in git, and adds native compilation dependency for the index (DuckDB is already a query engine — having it serve dual duty as index is circular)
- No index (parse .md files on every operation): Too slow at 500+ nodes. Parsing 500 YAML frontmatter files takes ~2s; reading one JSON file takes ~10ms
- Adjacency list in graph.json: Considered but flat edge array is simpler and sufficient — traversal algorithms already build adjacency maps in-memory from edge arrays

## R3: Push/Pull Diff Strategy

**Decision**: Content-hash based diff with per-node granularity

**Rationale**:
- On `ikai status` and before `push`: compute SHA-256 of each `.md` file, compare against `content_hash` in `graph.json`
- Hash mismatch = modified node. File exists but not in graph.json = new node. In graph.json but file missing = deleted node
- On `pull`: fetch remote nodes' `updated_at` timestamps, compare against local `graph.json` entries. Remote newer = incoming change. Both changed = conflict
- No three-way merge for v1 — conflicts halt the pull with a list, user resolves manually

**Diff categories**:
1. **Clean local** (hash matches graph.json): No action on push
2. **Modified local** (hash doesn't match): Push uploads new content, updates remote
3. **New local** (file not in graph.json): Push creates in remote
4. **Deleted local** (in graph.json, file missing): Push deletes from remote
5. **Remote newer** (remote updated_at > local graph.json): Pull updates local file
6. **Conflict** (local modified AND remote newer): Pull halts, user resolves

**Alternatives considered**:
- Git-style three-way merge: Too complex for v1, requires base snapshot storage
- Timestamp-only comparison: Unreliable across machines (clock skew), content hash is deterministic
- Full file comparison (no hash): Slower for large namespaces, hash is O(1) lookup vs O(n) string compare

## R4: Conflict Detection and Resolution

**Decision**: Halt-on-conflict with `--force` override for v1

**Rationale**:
- Simple and predictable: user always knows what happened
- No silent data loss — conflicts are always surfaced
- `--force` on pull overwrites local with remote (for "I just want the remote version" case)
- `--force` does NOT delete local-only nodes (safe behavior)
- Future: could add `--ours`/`--theirs` flags similar to git

**Conflict definition**: A node is in conflict when:
1. The local `.md` file content hash differs from `graph.json` (local was edited), AND
2. The remote node's `updated_at` is newer than the local `graph.json` entry's `updated_at`

**Resolution UX**:
```
$ ikai pull
Conflict detected in 2 nodes:
  nodes/kg-guided-expansion.md (local edit vs remote update)
  nodes/abstract.md (local edit vs remote update)

Resolve manually, then run `ikai pull` again.
Or use `ikai pull --force` to overwrite local changes with remote state.
```

## R5: .ikai/config.yaml Schema

**Decision**: Minimal YAML config with namespace, remote, and timestamps

**Schema**:
```yaml
namespace: "@alice/research"
remote: "prod"              # name of remote from ~/.ikai-data/remotes.json, or null
source_of_truth: "local"    # "local" or "remote"
created_at: "2026-04-11T10:00:00Z"
last_synced_at: null        # set after push/pull
```

**Rationale**:
- YAML for consistency with `.ikai-context.yaml` (existing convention)
- `remote` references a named remote in the global registry, not inline credentials (no secrets in project dirs)
- `source_of_truth` is explicit — no ambiguity about which direction wins
- `last_synced_at` enables push/pull to know the baseline for diff

## R6: Namespace Registry Design

**Decision**: Global JSON file at `~/.ikai-data/namespace-registry.json`

**Schema**:
```json
{
  "@alice/research": {
    "path": "/home/alice/research",
    "remote": "prod",
    "created_at": "2026-04-11T10:00:00Z"
  },
  "@bob/distributed-systems": {
    "path": "/home/alice/distributed-systems",
    "remote": "prod",
    "created_at": "2026-04-11T10:30:00Z"
  }
}
```

**Rationale**:
- `ikai namespaces` needs to list all local namespaces without scanning the entire filesystem
- Updated on `init`, `clone`, and when a pull creates a new local namespace
- If a path no longer exists (dir deleted), `namespaces` shows it as "(missing)" rather than crashing
- JSON for machine readability; human editing is not a use case for the registry

## R7: Remotes Config Design

**Decision**: Global JSON file at `~/.ikai-data/remotes.json`

**Schema**:
```json
{
  "default": "prod",
  "remotes": {
    "prod": {
      "url": "https://xyz.supabase.co",
      "anon_key": "eyJ..."
    },
    "staging": {
      "url": "https://staging-xyz.supabase.co",
      "anon_key": "eyJ..."
    }
  }
}
```

**Rationale**:
- Named remotes allow switching between environments (prod/staging/self-hosted)
- Credentials stored with `mode: 0o600` (same as existing config.json and auth.json)
- Default remote is used when no `--remote` flag is specified
- This replaces the current `~/.ikai-data/config.json` which stores inline Supabase credentials

## R8: MCP Server Removal Impact

**Decision**: Clean removal, no migration needed

**Rationale**:
- MCP server has zero downstream dependents in the codebase beyond its own tests
- Skills already call CLI directly — they never used MCP tools
- VS Code extension calls CLI via `cli-runner.ts` — never went through MCP
- The only references are: pnpm-workspace.yaml (implicit via `packages/*` glob), README docs, test files, spec docs, and copilot-instructions.md

**Files to delete**:
- `packages/mcp-server/` (entire directory)
- `tests/contract/mcp-schema-validation.test.ts`
- `tests/contract/mcp-tools.test.ts`

**Files to update**:
- `README.md` — remove MCP server section
- `tests/integration/setup-verification.test.ts` — remove mcp-server check
- `.github/copilot-instructions.md` — remove `@modelcontextprotocol/sdk` from active technologies
