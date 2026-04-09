# Tasks: Federated Knowledge Graph for AI Agents (IKAI)

**Input**: Design documents from `/specs/001-federated-knowledge-graph/`
**Prerequisites**: plan.md ✅ spec.md ✅ research.md ✅ data-model.md ✅ contracts/ ✅

---

## Phase 1: Setup

**Purpose**: Monorepo initialization, shared tooling, and CI scaffolding.

- [x] T001 Initialize pnpm monorepo workspace with `package.json` workspaces at repo root
- [x] T002 [P] Scaffold `packages/cli/` with TypeScript 5.x config, Vitest, and bin entry in `packages/cli/package.json`
- [x] T003 [P] Scaffold `packages/mcp-server/` with TypeScript config and `@modelcontextprotocol/sdk` v1.x in `packages/mcp-server/package.json`
- [x] T004 [P] Scaffold `packages/vscode-extension/` with VS Code Extension toolchain (`@vscode/vsce`, `esbuild`) in `packages/vscode-extension/package.json`
- [x] T005 [P] Scaffold `packages/cloud-api/` as Supabase project directory with `supabase/` folder structure in `packages/cloud-api/`
- [x] T006 [P] Create `scripts/bash/` and `scripts/powershell/` directories with placeholder scripts
- [x] T007 [P] Create `tests/contract/`, `tests/integration/`, `tests/fixtures/` directories with README stubs
- [x] T008 Configure root-level `tsconfig.base.json` with shared TypeScript 5.x settings (strict, ESM, Node20 target)
- [x] T009 [P] Configure root-level ESLint + Prettier for all packages
- [x] T010 Add root `pnpm build`, `pnpm test`, `pnpm lint` scripts that delegate to all packages

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Cloud schema, auth, local DuckDB store, and CLI skeleton must exist before any user story can be implemented.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

### Supabase Schema

- [x] T011 Write Supabase migration `0001_nodes.sql` — create `nodes` table with all fields, indexes, and constraints per `data-model.md` in `packages/cloud-api/migrations/`
- [x] T012 [P] Write Supabase migration `0002_edges.sql` — create `edges` table with unique composite index `(from_node, to_node, type)` in `packages/cloud-api/migrations/`
- [x] T013 [P] Write Supabase migration `0003_supporting_tables.sql` — create `namespace_grants`, `operation_log`, `raw_sources`, `subscriptions` tables in `packages/cloud-api/migrations/`
- [x] T014 Write Supabase migration `0004_rls.sql` — enable RLS on all tables, write read/write policies for owner, collaborator, and subscriber tiers per `data-model.md` in `packages/cloud-api/migrations/`
- [ ] T015 Verify migrations apply cleanly against local Supabase (`supabase db push`), add smoke test in `packages/cloud-api/tests/`

### CLI Skeleton + Store Layer

- [x] T016 Define shared TypeScript types for `Node`, `Edge`, `NamespaceGrant`, `OperationLogEntry`, `RawSource` matching `data-model.md` in `packages/cli/src/schema/types.ts`; `Node` MUST include `last_confirmed_at: string` (ISO 8601 timestamptz) per FR-001
- [x] T017 Implement Supabase cloud store client (CRUD wrappers for nodes, edges, grants, log, raw_sources) using `@supabase/supabase-js` in `packages/cli/src/store/cloud.ts`
- [x] T018 Implement DuckDB local projection client using `@duckdb/node-api` — mirror schema from migrations, expose same CRUD interface as cloud client in `packages/cli/src/store/local.ts`
- [x] T019 Implement store router in `packages/cli/src/store/index.ts` — writes go to cloud first, then sync to local; reads check local first; if cloud unreachable, return read-only mode error on writes
- [x] T020 Implement `--json` output formatter and human-readable formatter in `packages/cli/src/output/`
- [x] T021 Bootstrap CLI entry point with `commander` or `yargs`, global `--json` flag, and error handler in `packages/cli/src/index.ts`
- [x] T098 Implement `ikai --version` and `ikai help` commands in `packages/cli/src/commands/meta.ts` — done alongside CLI bootstrap for early debuggability

### Auth

- [x] T022 Implement `ikai auth login` — initiate Supabase OAuth flow (GitHub/Google), store JWT in `~/.ikai-data/auth.json` in `packages/cli/src/commands/auth.ts`
- [x] T023 [P] Implement `ikai auth logout` — clear stored JWT in `packages/cli/src/commands/auth.ts`
- [x] T024 [P] Implement `ikai auth status` — show authenticated user and namespace root from stored JWT, output per `contracts/cli-contract.md` in `packages/cli/src/commands/auth.ts`
- [x] T025 Implement namespace authority enforcer in `packages/cli/src/auth/authority.ts` — given current JWT and target namespace, return `OWNER | COLLABORATOR | READ_ONLY | DENIED`; used by every write command

**Checkpoint**: Cloud schema is live, CLI can auth, store layer works — user story implementation can begin.

---

## Phase 3: User Story 1 — Ingest a Source and Build Knowledge (Priority: P1) 🎯 MVP

**Goal**: User can ask agent to process a markdown source; system creates nodes, edges, wiki pages, and log entries in one operation.

**Independent Test**: Run `ikai ingest ./sample.md --namespace @dev/test`, verify nodes and edges appear in Supabase, wiki pages exist at `~/.ikai-data/wiki/`, and `log.md` has a new entry.

### Core Graph CRUD (needed by ingest)

- [x] T026 Implement `ikai add node` command with validation per `contracts/cli-contract.md` in `packages/cli/src/commands/add.ts`; use store router and authority enforcer
- [x] T027 [P] Implement `ikai add edge` command with validation (no self-loops, unique composite check) in `packages/cli/src/commands/add.ts`; when edge type is `supports` or `derived_from`, update `last_confirmed_at` on the target node to `NOW()` after successful creation
- [x] T028 [P] Implement `ikai update node` command in `packages/cli/src/commands/update.ts`
- [x] T029 [P] Implement `ikai remove node` and `ikai remove edge` commands with cascade logic in `packages/cli/src/commands/remove.ts`

### Ingest Pipeline

- [x] T030 [US1] Implement title pre-filter dedup utility in `packages/cli/src/ingest/dedup.ts` — query `(namespace, title)` index, return candidate matches ranked by title similarity
- [x] T031 [US1] Implement graph diff utility in `packages/cli/src/graph/diff.ts` — given a proposed node/edge set and current graph state, return `{ toCreate, toUpdate, toSkip }`; this is the single shared diff implementation used by both ingest (T033) and federation sync (T083)
- [x] T032 [US1] Implement raw source storage — SHA-256 content hash dedup check, store file in Supabase Storage, record metadata in `raw_sources` table in `packages/cli/src/ingest/source-store.ts`
- [x] T033 [US1] Implement `ikai ingest <path> --namespace <ns> --extracted <json-path|->` command — accept LLM extraction JSON (per Ingest Extraction Schema in `contracts/cli-contract.md`), orchestrate source store → dedup check → graph diff (T031) → node/edge CRUD → render → log in `packages/cli/src/commands/ingest.ts`; output per `contracts/cli-contract.md`

### Render + Index + Log

- [x] T034 [US1] Implement wiki page renderer in `packages/cli/src/render/wiki.ts` — generate markdown from a node's title, body, type, confidence, edges, and source backlinks; write to `~/.ikai-data/wiki/@namespace/`
- [x] T035 [US1] Implement `ikai render <node-id>` and `ikai render --all` commands in `packages/cli/src/commands/render.ts`
- [x] T036 [US1] Implement index.md maintenance in `packages/cli/src/render/index.ts` — regenerate content-oriented catalog grouped by namespace after every ingest/mutation
- [x] T037 [US1] Implement append-only `log.md` writer in `packages/cli/src/render/log.ts` — called by every mutation command, records operation, actor, namespace, target IDs, and timestamp

**Checkpoint**: `ikai ingest` runs end-to-end — source stored, nodes/edges in Supabase, wiki pages rendered, index and log updated.

---

## Phase 4: User Story 2 — Query and Navigate the Knowledge Graph (Priority: P1)

**Goal**: Agent can traverse the graph using named algorithms to assemble bounded context for any question.

**Independent Test**: Populate fixture graph (`tests/fixtures/sample-graph.json`), run `ikai traverse <id> --algo bfs --depth 3 --json`, verify correct node set and hop distances returned.

### Graph Engine Core

- [x] T038 [US2] Implement adjacency list builder from DuckDB local projection in `packages/cli/src/graph/adjacency.ts` — used as the in-memory structure for all traversal algorithms
- [x] T039 [US2] Implement BFS traversal in `packages/cli/src/graph/bfs.ts` — returns nodes with hop distance, respects depth limit and direction (inbound/outbound/both)
- [x] T040 [P] [US2] Implement DFS traversal in `packages/cli/src/graph/dfs.ts`
- [x] T041 [P] [US2] Implement k-hop expansion in `packages/cli/src/graph/khop.ts`
- [x] T042 [P] [US2] Implement bidirectional shortest-path in `packages/cli/src/graph/shortest-path.ts`
- [x] T043 [P] [US2] Implement topological sort in `packages/cli/src/graph/topo-sort.ts` — used by parent/prerequisite tracing
- [x] T044 [US2] Implement `ikai traverse` command wiring all algorithms, output per `contracts/cli-contract.md` in `packages/cli/src/commands/traverse.ts`

### First-Class Traversal Verbs

- [x] T045 [P] [US2] Implement `ikai parents <id>` — follow incoming edges, return nodes with edge type in `packages/cli/src/commands/parents.ts`
- [x] T046 [P] [US2] Implement `ikai children <id>` — follow outgoing edges in `packages/cli/src/commands/children.ts`
- [x] T047 [P] [US2] Implement `ikai tree <id> --depth <n>` — bounded hierarchy from node in `packages/cli/src/commands/tree.ts`
- [x] T048 [P] [US2] Implement `ikai explain <id>` — node summary + provenance chain + top neighbors in `packages/cli/src/commands/explain.ts`
- [x] T049 [US2] Implement `ikai context <id> [--max-nodes <n>]` — optimal node set for LLM prompt assembly (hub-weighted k-hop, default --max-nodes 20); agent passes its own context budget via this flag in `packages/cli/src/commands/context.ts`

**Checkpoint**: All traversal commands work against the fixture graph. `ikai traverse`, `ikai parents`, `ikai children`, `ikai tree`, `ikai explain`, `ikai context` all produce correct `--json` output.

---

## Phase 5: User Story 3 — Maintain Graph Health via Lint (Priority: P2)

**Goal**: Agent can run a health check and receive a structured report of issues to address.

**Independent Test**: Load fixture graph with known issues (orphan nodes, a cycle, stale node at 120 days, contradiction edge), run `ikai lint --json`, verify report identifies all issues with correct types and node IDs.

### Analysis Primitives (needed by lint)

- [x] T050 [US3] Implement cycle detection (DFS-based) in `packages/cli/src/graph/cycles.ts` — returns all cycles as ordered node ID arrays
- [x] T051 [P] [US3] Implement orphan detection in `packages/cli/src/lint/orphans.ts` — nodes with degree 0
- [x] T052 [P] [US3] Implement stale claim detector in `packages/cli/src/lint/stale.ts` — compute `confidence(t) = base_confidence × 0.95 ^ ((now - last_confirmed_at).days / 30)` per node, flag nodes below 0.3 threshold; reads `last_confirmed_at` field (NOT `updated_at`) per FR-020
- [x] T053 [P] [US3] Implement missing backlink detector in `packages/cli/src/lint/backlinks.ts` — for each `derived_from` edge, verify reverse `supports` or `mentions` edge exists
- [x] T054 [P] [US3] Implement transitive reduction pass in `packages/cli/src/lint/transitive-reduction.ts` — identify redundant edges inferrable transitively
- [x] T075 [P] [US3] Implement betweenness centrality in `packages/cli/src/analysis/betweenness.ts` — used by lint for bridge detection and by federation publish quality gate
- [x] T076 [P] [US3] Implement Louvain community detection in `packages/cli/src/analysis/community.ts`
- [x] T077 [P] [US3] Implement strongly connected components (Tarjan's algorithm) in `packages/cli/src/analysis/scc.ts`
- [x] T078 [P] [US3] Implement articulation point finder in `packages/cli/src/analysis/articulation.ts`
- [x] T079 [US3] Implement link prediction (common-neighbor score) in `packages/cli/src/analysis/link-prediction.ts`
- [x] T080 [US3] Implement graph diff utility in `packages/cli/src/graph/diff.ts` — canonical implementation (see also T031 which references this same file); given two snapshots of a namespace, return `{ added, updated, removed }` for nodes and edges
- [x] T055 [US3] Implement `ikai lint [--namespace <ns>] [--suggest] [--show-proposals]` command — aggregate all lint checks, output structured report per `contracts/cli-contract.md` in `packages/cli/src/commands/lint.ts`; `--show-proposals` lists open proposal nodes

**Checkpoint**: `ikai lint --json` returns report with correct `orphans`, `stale`, `cycles`, `contradictions`, `missing_backlinks`, `suggested_questions` arrays against the issues fixture.

---

## Phase 6: User Story 4 — Namespace Authority and Cross-Namespace Proposals (Priority: P2)

**Goal**: Writes to owned namespaces execute immediately; writes to read-only namespaces create proposal nodes automatically, transparent to the agent.

**Independent Test**: Configure two namespaces (owned + read-only), attempt `ikai add node` to each, verify owned write executes and read-only write produces a proposal node with `proposes_change_to` edge.

- [x] T056 [US4] Integrate authority enforcer (T025) into every write command (`add`, `update`, `remove`, `ingest`) — check authority tier before executing, return `NAMESPACE_DENIED` error with proposal option if read-only in `packages/cli/src/auth/authority.ts`
- [x] T057 [US4] Implement proposal creation in `packages/cli/src/auth/proposals.ts` — when write to unowned namespace is intercepted, create proposal node in actor's namespace + `proposes_change_to` edge to target node id
- [x] T058 [US4] Implement `ikai propose edge --from <id> --to <federated-id>` command for safe cross-namespace edge proposals in `packages/cli/src/commands/propose.ts`
- [x] T059 [US4] Implement namespace grant management — `ikai grant <namespace> --to <user> --permission write/read` and `ikai revoke` in `packages/cli/src/commands/grant.ts`; store grants in `namespace_grants` table; `--json` output shapes defined in `contracts/cli-contract.md`
- [x] T102 [US4] Implement `ikai propose accept <proposal-id>` — apply the proposed change to the target namespace (re-check write authority at accept time), set proposal node `status = ACCEPTED`, **delete** the `proposes_change_to` edge (the proposal node is the historical record); output per `contracts/cli-contract.md` in `packages/cli/src/commands/propose.ts`
- [x] T103 [US4] Implement `ikai propose reject <proposal-id> [--reason <text>]` — set proposal node `status = REJECTED`, record rejection reason in operation log, **delete** the `proposes_change_to` edge; output per `contracts/cli-contract.md` in `packages/cli/src/commands/propose.ts`

**Checkpoint**: Authority enforcement is active on all write commands. Proposal creation works. Grants can be issued and revoked. Proposals can be accepted and rejected.

---

## Phase 7: User Story 6 — Project-Scoped Context Mounting (Priority: P2)

**Goal**: Agent reads `.ikai-context.yaml` in the current project directory and automatically loads the specified namespaces from the cloud store into the local projection.

**Independent Test**: Create `.ikai-context.yaml` mounting `@dev/test`, run `ikai mount` (or `ikai sync --context`), verify namespace nodes appear in local DuckDB and are queryable.

- [x] T060 [US6] Implement `.ikai-context.yaml` parser in `packages/cli/src/auth/context-file.ts` — read `mount_namespaces`, `readonly_namespaces`, `active_skill` fields from nearest `.ikai-context.yaml` up the directory tree
- [x] T061 [US6] Implement `ikai mount` command — pull listed namespaces from Supabase into local DuckDB projection, apply readonly constraints in `packages/cli/src/commands/mount.ts`; `--json` output shape defined in `contracts/cli-contract.md`
- [x] T062 [US6] Auto-detect `.ikai-context.yaml` at CLI startup — if present, load context and set readonly namespace list before any command runs in `packages/cli/src/index.ts`

**Checkpoint**: Opening a project with `.ikai-context.yaml` automatically constrains write operations per its `readonly_namespaces` list.

---

## Phase 8: User Story 7 — Visual Graph Explorer in VS Code (Priority: P2)

**Goal**: User can open a VS Code panel showing the live graph, inspect nodes, filter by namespace/type, and drag nodes into Copilot Chat as context.

**Independent Test**: Populate graph, open IKAI Graph panel in VS Code, verify nodes and edges render, click a node to see its detail, use "Attach to Chat" button, verify node content appears in Copilot Chat context.

### CLI Support for Visualization

- [x] T063 [US7] Implement `ikai hubs --namespace <ns> --json` using degree centrality and PageRank in `packages/cli/src/analysis/hub-metrics.ts` and `packages/cli/src/commands/hubs.ts`
- [x] T064 [P] [US7] Implement `ikai graph --namespace <ns> [--filter-type <type>] [--search <query>] --json` — returns full node+edge set for visualization polling; `--json` output shape defined in `contracts/cli-contract.md` in `packages/cli/src/commands/graph.ts`

### VS Code Extension

- [x] T065 [US7] Implement extension activation and CLI subprocess runner in `packages/vscode-extension/src/extension/index.ts` — wrapper that spawns `ikai <cmd> --json` and parses stdout
- [x] T066 [US7] Implement `IKAIGraphPanel` webview provider in `packages/vscode-extension/src/extension/graph-panel.ts` — creates WebviewPanel, sends graph data, handles postMessage protocol per `contracts/vscode-extension-contract.md`
- [x] T067 [US7] Implement webview HTML + `force-graph` renderer in `packages/vscode-extension/src/webview/index.html` and `packages/vscode-extension/src/webview/graph.ts` — node type color coding, pan/zoom, click-to-select
- [x] T068 [US7] Implement node detail inspector panel in webview — on node click, show title, type, namespace, body, confidence, connected edges in `packages/vscode-extension/src/webview/inspector.ts`
- [x] T069 [US7] Implement namespace/type/search filter controls in webview — filter updates graph data without re-fetching from CLI in `packages/vscode-extension/src/webview/filters.ts`
- [x] T070 [US7] Register `ikai_get_node` and `ikai_get_context` Language Model Tools in `packages/vscode-extension/src/extension/lm-tools.ts` per `contracts/vscode-extension-contract.md` — selected nodes returned as `LanguageModelToolResult`
- [x] T071 [US7] Register `@ikai` Chat Participant in `packages/vscode-extension/src/extension/chat-participant.ts` — handles graph queries by calling CLI and returning structured markdown responses
- [x] T072 [US7] Register `ikai.openGraphPanel` and `ikai.attachToChat` VS Code commands in `packages/vscode-extension/src/extension/commands.ts`
- [x] T073 [US7] Implement graph auto-refresh — extension host polls `ikai graph --namespace <ns> --json` at a configurable interval (default 10 s), compares result hash to previous, and pushes `graphUpdated` postMessage to the webview when the graph has changed in `packages/vscode-extension/src/extension/graph-panel.ts`; the extension MUST NOT connect directly to Supabase real-time
- [x] T074 [US7] Write `packages/vscode-extension/package.json` manifest — `contributes.commands`, `contributes.viewsContainers`, `contributes.languageModelTools`, `contributes.chatParticipants`

**Checkpoint**: VS Code extension installs, graph panel opens with live data, node inspector works, Language Model Tools callable from Copilot Chat.

---

## Phase 9: User Story 5 — Federated Sync and Merge (Priority: P3)

**Goal**: User subscribes to remote namespaces, syncs, gets non-conflicting updates applied and conflicts surfaced as proposals.

**Independent Test**: Publish a namespace from dev account, subscribe from test account, add new nodes to dev, run `ikai sync` from test, verify new nodes appear and a conflict produces a proposal node.

### Federation Commands

- [x] T081 [US5] Implement `ikai publish <namespace>` — run lint gate (zero critical issues), snapshot namespace graph, write to `subscriptions` registry in Supabase in `packages/cli/src/commands/federation.ts`
- [x] T082 [US5] Implement `ikai subscribe <namespace>` — add entry to local `subscriptions` table, pull initial namespace snapshot into local DuckDB in `packages/cli/src/commands/federation.ts`
- [x] T083 [US5] Implement `ikai sync` — for each subscribed namespace, pull diff since last `synced_at` using `packages/cli/src/graph/diff.ts` (shared with T031), apply non-conflicting adds/updates, convert conflicts to proposal nodes per authority model in `packages/cli/src/commands/federation.ts`

**Checkpoint**: Full federation loop works — publish, subscribe, sync with merge, proposal creation for conflicts.

---

## Phase 10: MCP Server (Parallel to US3+)

**Goal**: Any MCP-compatible agent (Claude Code, Copilot, Cursor) can call all IKAI operations as JSON-RPC tools without knowing the CLI exists.

**Independent Test**: Start MCP server via stdio, send `tools/call` for `ikai_ingest` with a fixture source, verify CLI is invoked and `--json` response parsed correctly.

- [x] T084 [P] Implement MCP server bootstrap with `McpServer` from `@modelcontextprotocol/sdk` v1.x, stdio transport in `packages/mcp-server/src/index.ts`
- [x] T085 [P] Implement CLI subprocess runner utility in `packages/mcp-server/src/runner.ts` — spawns `ikai <args> --json`, collects stdout, returns parsed JSON or `isError` response
- [x] T086 [P] Register all mutation tools (`ikai_ingest`, `ikai_add_node`, `ikai_add_edge`, `ikai_update_node`, `ikai_remove`) per `contracts/mcp-contract.md` in `packages/mcp-server/src/tools/mutations.ts`
- [x] T087 [P] Register all traversal tools (`ikai_traverse`, `ikai_parents`, `ikai_children`, `ikai_hubs`, `ikai_explain`, `ikai_context`) in `packages/mcp-server/src/tools/traversal.ts`
- [x] T088 [P] Register maintenance tools (`ikai_lint`, `ikai_render`, `ikai_sync`, `ikai_publish`) in `packages/mcp-server/src/tools/maintenance.ts`
- [x] T089 [P] Register `ikai_index` as an MCP Resource (reads `~/.ikai-data/wiki/index.md`) in `packages/mcp-server/src/resources.ts`

**Checkpoint**: MCP server registers all tools per contract, CLI subprocess runner works, all tool calls produce correct `isError: false` responses.

---

## Phase 11: Automation Scripts

**Purpose**: Provide Bash/PowerShell multi-step automation helpers that chain CLI commands.

- [x] T090 [P] Write `scripts/bash/ingest-pipeline.sh` — `ikai ingest $1 --namespace $2` → `ikai lint --namespace $2` → `ikai render --all`; mirror in `scripts/powershell/ingest-pipeline.ps1`
- [x] T091 [P] Write `scripts/bash/sync-and-review.sh` — `ikai sync` → `ikai lint --show-proposals --json` to discover current open proposals → `ikai traverse <id> --algo bfs --depth 1 --json` for each proposal; mirror in `scripts/powershell/sync-and-review.ps1`
- [x] T092 [P] Write `scripts/bash/health-check.sh` — `ikai lint --suggest --json` → pretty-print report; mirror in `scripts/powershell/health-check.ps1`

---

## Phase 12: Polish & Cross-Cutting Concerns

- [x] T093 [P] Write CLI `--json` output contract tests for all commands per `contracts/cli-contract.md` in `tests/contract/`
- [x] T094 [P] Write MCP tool schema validation tests against `contracts/mcp-contract.md` in `tests/contract/`
- [ ] T095 Write end-to-end integration test: auth login → ingest → traverse → lint → sync round-trip in `tests/integration/`
- [x] T096 [P] Create fixture graph files (`tests/fixtures/sample-graph.json`, `tests/fixtures/issues-graph.json`, `tests/fixtures/sample-source.md`) for use across all test phases
- [x] T097 [P] Write `quickstart.md` setup verification script — automated check that `pnpm install`, `supabase start`, `ikai auth status` all succeed
- [x] T099 Write Vitest benchmark for `ikai traverse --algo bfs --json` against a 10k-node fixture graph — assert p95 completion under 3 seconds (SC-003) in `tests/contract/benchmarks/traverse-perf.bench.ts`
- [x] T100 Write duplicate-rate validation test — ingest two overlapping 10-source corpora from `tests/fixtures/`, assert resulting graph has fewer than 5% duplicate nodes by title (SC-002) in `tests/integration/dedup-rate.test.ts`
- [x] T101 Write RLS bypass security test — use the Supabase JS client directly (bypassing CLI) to attempt a write to another user's namespace, assert HTTP 403 is returned (SC-005) in `tests/contract/rls-bypass.test.ts`

---

## Dependencies

```
Phase 1 (Setup)
  └── Phase 2 (Foundational: schema, store, auth, CLI skeleton)
        ├── Phase 3 (US1: Ingest) ← MVP
        ├── Phase 4 (US2: Query/Traverse) ← requires Phase 2 complete (T016 types, T018 DuckDB, T019 store router)
        ├── Phase 5 (US3: Lint) ← requires Phase 4 graph engine (T038–T043) for cycle/topo algorithms
        ├── Phase 6 (US4: Authority) ← can start after T025 (authority enforcer)
        ├── Phase 7 (US6: Context Mounting) ← can start after T017–T019 (store layer)
        ├── Phase 8 (US7: VS Code Extension) ← requires T063–T064 (CLI graph/hubs commands)
        ├── Phase 9 (US5: Federation) ← requires Phase 5 + Phase 6 complete
        └── Phase 10 (MCP Server) ← can start in parallel with Phase 5+
```

## Parallel Execution Opportunities

| Story | Can run in parallel with |
|-------|--------------------------|
| US1 (Ingest) | US2 (Traverse) — share CLI skeleton, different sub-modules |
| US2 (Traverse) graph algorithms (T039–T043) | All [P]-marked traversal tasks |
| US3 (Lint) analysis tasks (T075–T079) | All [P]-marked analysis tasks |
| US4 (Authority) | US6 (Context Mounting) |
| Phase 10 (MCP Server) | Phase 5, 6, 7 |
| Phase 11 (Scripts) | Any phase after Phase 2 |

## Implementation Strategy

**MVP (deliver first)**: Phases 1 + 2 + 3 — monorepo setup, Supabase schema, CLI auth, and `ikai ingest` end-to-end. This delivers the fundamental compounding-knowledge value proposition.

**Increment 2**: Phase 4 (traversal commands) — transforms the graph from a write-only store into a navigable knowledge base.

**Increment 3**: Phases 5 + 6 (lint + namespace authority) — makes the system reliable and maintainable.

**Increment 4**: Phases 7 + 8 (context mounting + VS Code extension) — makes the system practical for daily development workflows.

**Increment 5**: Phases 9 + 10 + 11 (federation + MCP server + scripts) — makes the system a platform.

---

## Summary

| Category | Count |
|----------|-------|
| Total tasks | 103 |
| Parallelizable [P] tasks | 52 |
| Phase 1 Setup | 10 |
| Phase 2 Foundational | 16 (incl. T098 moved from Phase 12) |
| US1 (Ingest) tasks | 12 |
| US2 (Traverse) tasks | 12 |
| US3 (Lint + Analysis) tasks | 16 (incl. T075–T080 moved from Phase 9) |
| US4 (Authority) tasks | 6 (incl. T102, T103 propose accept/reject) |
| US5 (Federation) tasks | 5 (analysis moved to Phase 5) |
| US6 (Context Mounting) tasks | 3 |
| US7 (VS Code Extension) tasks | 12 |
| MCP Server tasks | 6 |
| Scripts tasks | 3 |
| Polish tasks | 9 (incl. T099 perf benchmark, T100 dedup rate, T101 RLS bypass) |
| MVP scope | Phases 1–3 (38 tasks) |
