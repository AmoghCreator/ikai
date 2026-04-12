# Implementation Plan: Local-First Restructure

**Branch**: `003-local-first-restructure` | **Date**: 2026-04-11 | **Spec**: [spec.md](spec.md)
**Input**: Feature specification from `/specs/003-local-first-restructure/spec.md`

## Summary

Restructure ikai from cloud-primary storage to local-first with optional remote sync. Knowledge nodes become individual `.md` files with YAML frontmatter in per-namespace directories following a `.ikai/` + `nodes/` convention (analogous to `.git/`). Add Git-like operations (`init`, `status`, `diff`, `push`, `pull`, `clone`, `remote`). Make Supabase an optional remote rather than a prerequisite. Remove the MCP server package in favour of skill-driven agent interaction via CLI.

## Technical Context

**Language/Version**: TypeScript 5.x (Node.js 20 LTS)  
**Primary Dependencies**: Commander 12.x (CLI), `@duckdb/node-api` 1.5.x (local query engine), `@supabase/supabase-js` 2.x (optional remote), `js-yaml` (YAML frontmatter parsing)  
**Storage**: Local: `.ikai/graph.json` + `nodes/*.md` files + DuckDB for query. Remote: Supabase (PostgreSQL + RLS)  
**Testing**: Vitest 2.x  
**Target Platform**: Linux, macOS, Windows (Node.js 20 LTS)  
**Project Type**: CLI + VS Code extension (monorepo)  
**Performance Goals**: `ikai init` < 1s, `ikai status` on 500 nodes < 2s, `ikai push` 10 changed nodes < 10s  
**Constraints**: Offline-capable for all local operations, zero external dependencies for first-run  
**Scale/Scope**: Single-user to small-team namespaces, 10–5000 nodes per namespace, ~50 nodes typical

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|-----------|--------|-------|
| I. Graph Is Source of Truth | **VIOLATION — JUSTIFIED** | Spec 003 intentionally makes local `.md` files the source of truth for local-first mode. `graph.json` is a derived index. Remote (cloud) becomes source of truth only when the user explicitly configures and syncs to it. **Justification**: The original cloud-primary model required Supabase setup before first use, blocking open-source adoption. The graph data remains consistent — just the canonical location shifts from cloud-only to user-selected (local or remote). |
| II. CLI Is the Application | **PASS** | All new commands (`init`, `status`, `diff`, `push`, `pull`, `clone`, `remote`) are CLI operations. No logic moves outside the CLI. |
| III. Agent-Agnostic via MCP | **VIOLATION — JUSTIFIED** | MCP server is being removed. Agent interaction moves to skills calling CLI directly. **Justification**: The MCP server was a pure passthrough (spawn `ikai --json`). Skills achieve the same result with zero config, no separate process, and work with any agent that has terminal access. The CLI's `--json` output remains the machine interface. |
| IV. Namespace Authority | **PASS** | All access control (grants, RLS, proposals) unchanged. Push validates authority before upload. |
| V. Scripts Are Automation Helpers | **PASS** | No change to script layer. |
| VI. Federated by Design | **PASS** | Push/pull/clone enable federation. Cross-namespace remote query preserved. |
| VII. Lives Outside Codebases | **VIOLATION — JUSTIFIED** | Node `.md` files now live in namespace directories alongside user projects. **Justification**: The previous model stored everything in `~/.ikai-data/` — invisible and disconnected. Putting nodes in browsable directories is the core UX improvement. The `.ikai/` convention clearly separates ikai machinery from project files. Knowledge is still decoupled from any single codebase — each namespace has its own directory. |
| VIII. Cloud-Primary, Local-Projected | **VIOLATION — JUSTIFIED** | Local becomes the default; cloud becomes an optional remote. **Justification**: Cloud-primary created a hard dependency on Supabase for first-time users. Local-first with optional remote sync follows the Git model — zero setup to start, connect a remote when ready. This is the single most important change for open-source adoption. |
| IX. OAuth Identity | **PASS** | Auth unchanged. Local-only mode works without auth; remote ops require login. |
| X. Visual Graph Explorer | **PASS** | VS Code extension reads `nodes/` and `graph.json` from workspace. No architectural change. |

**Gate result**: 4 violations, all justified. The violations are intentional architectural decisions documented in the spec's Clarifications section and driven by the open-source-first adoption goal. The constitution will need a v4.0.0 amendment after this feature ships.

## Project Structure

### Documentation (this feature)

```text
specs/003-local-first-restructure/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/           # Phase 1 output
│   └── cli-contract.md  # New/changed CLI commands
└── tasks.md             # Phase 2 output (via /speckit.tasks)
```

### Source Code (repository root)

```text
packages/
├── cli/
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── index.ts                  # CLI entrypoint — register new commands
│       ├── config.ts                 # Global config (~/.ikai-data/) — add remotes.json, namespace-registry.json
│       ├── auth/
│       │   ├── token.ts              # Unchanged
│       │   ├── authority.ts          # Unchanged
│       │   └── context-file.ts       # Adapt: .ikai-context.yaml → .ikai/config.yaml
│       ├── commands/
│       │   ├── init.ts               # NEW — ikai init <name> | ikai init .
│       │   ├── status.ts             # NEW — ikai status
│       │   ├── diff.ts               # NEW — ikai diff [node-slug]
│       │   ├── push.ts               # NEW — ikai push
│       │   ├── pull.ts               # NEW — ikai pull
│       │   ├── clone.ts              # NEW — ikai clone @user/namespace
│       │   ├── remote.ts             # NEW — ikai remote add|list|remove|set-default
│       │   ├── namespaces.ts         # NEW — ikai namespaces [--shared|--local]
│       │   ├── ingest.ts             # MODIFY — write to local .md + graph.json instead of cloud
│       │   ├── add.ts                # MODIFY — write to local .md + graph.json
│       │   ├── update.ts             # MODIFY — write to local .md + graph.json
│       │   ├── remove.ts             # MODIFY — remove local .md + update graph.json
│       │   ├── render.ts             # MODIFY — render from graph.json, not cloud store
│       │   ├── lint.ts               # MODIFY — add --sync flag to sync .md → graph.json
│       │   ├── traverse.ts           # MODIFY — add --remote flag for remote traversal
│       │   ├── search.ts             # MODIFY — add --remote/--namespace flags
│       │   ├── mount.ts              # DEPRECATE — replaced by ikai init / ikai clone
│       │   └── ... (auth, grant, propose, federation, hubs, analyse — unchanged)
│       ├── local/                    # NEW module — local filesystem operations
│       │   ├── node-file.ts          # Read/write node .md files (YAML frontmatter + body)
│       │   ├── graph-index.ts        # Read/write/rebuild .ikai/graph.json
│       │   ├── namespace-config.ts   # Read/write .ikai/config.yaml
│       │   ├── namespace-registry.ts # Global registry at ~/.ikai-data/namespace-registry.json
│       │   ├── remote-config.ts      # Global remotes at ~/.ikai-data/remotes.json
│       │   └── source-store.ts       # Copy/download sources to .ikai/sources/
│       ├── sync/                     # NEW module — push/pull/clone logic
│       │   ├── diff-engine.ts        # Compare local .md files vs graph.json
│       │   ├── push.ts               # Upload local changes to remote
│       │   ├── pull.ts               # Download remote changes to local
│       │   └── conflict.ts           # Detect and report conflicts
│       ├── graph/                    # Unchanged — traversal algorithms
│       ├── ingest/                   # MODIFY — output target changes from cloud to local
│       ├── lint/                     # MODIFY — add sync mode
│       ├── render/                   # MODIFY — render from local graph.json
│       ├── store/                    # MODIFY — CloudStore becomes optional remote adapter
│       │   ├── cloud.ts              # Unchanged (used by push/pull/clone)
│       │   ├── local.ts              # MODIFY — DuckDB loads from graph.json
│       │   └── index.ts              # MODIFY — StoreRouter logic changes
│       ├── schema/
│       │   ├── types.ts              # MODIFY — add NodeFile interface, RemoteConfig, NamespaceConfig
│       │   └── validation.ts         # Unchanged
│       ├── analysis/                 # Unchanged
│       └── output/                   # Unchanged
├── vscode-extension/                # MODIFY — read from workspace nodes/ and .ikai/graph.json
│   └── src/
│       └── extension/
│           ├── graph-panel.ts        # MODIFY — load graph from .ikai/graph.json in workspace
│           └── commands.ts           # MODIFY — reference new CLI commands
└── [mcp-server/]                    # DELETE — entire package removed
```

```text
# Per-namespace directory structure (created by ikai init or ikai clone)
<namespace-dir>/
├── .ikai/
│   ├── config.yaml           # namespace, remote, created_at, source_of_truth
│   ├── graph.json            # derived index: all nodes + edges for fast traversal
│   └── sources/              # raw ingested documents (immutable)
│       ├── paper.md
│       └── article.md
└── nodes/                    # user-visible, user-editable node files
    ├── abstract.md
    ├── kg-guided-expansion.md
    └── semantic-retrieval.md
```

**Structure Decision**: Monorepo with 2 packages (CLI + VS Code extension). MCP server package removed. CLI gains two new modules: `local/` (filesystem operations for `.ikai/` and `nodes/`) and `sync/` (push/pull/clone logic). Existing modules (`commands/`, `store/`, `ingest/`, `lint/`, `render/`) are modified to operate on local files first. CloudStore remains as the remote adapter used only by sync operations.

## Complexity Tracking

> Constitution violations justified above. Key architectural change: source of truth moves from cloud-only to user-selected (local default, remote optional). This simplifies first-run but adds a sync layer (push/pull/clone/conflict detection). Net complexity change is roughly neutral — the StoreRouter's cloud-first write logic is replaced by local file writes + explicit sync, which is simpler to reason about.

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| [e.g., 4th project] | [current need] | [why 3 projects insufficient] |
| [e.g., Repository pattern] | [specific problem] | [why direct DB access insufficient] |
