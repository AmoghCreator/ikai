# Tasks: Local-First Restructure

**Input**: Design documents from `/specs/003-local-first-restructure/`
**Prerequisites**: plan.md ✅, spec.md ✅, research.md ✅, data-model.md ✅, contracts/cli-contract.md ✅, quickstart.md ✅

**Tests**: Not explicitly requested in spec — test tasks omitted. Existing test files that reference MCP are handled in the cleanup phase.

**Organization**: Tasks grouped by user story (10 stories from spec.md). Each story can be implemented and tested independently after the foundational phase.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2)
- Exact file paths included in every task

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Add dependencies, create TypeScript interfaces, and scaffold new modules

- [X] T001 Add `gray-matter` dependency to packages/cli/package.json
- [X] T002 [P] Add `NodeFile`, `GraphIndex`, `GraphNodeEntry`, `GraphEdgeEntry`, `EdgeRef`, `NamespaceConfig`, `RemotesConfig`, `RemoteEntry`, `NamespaceRegistry` interfaces to packages/cli/src/schema/types.ts per data-model.md
- [X] T003 [P] Create empty barrel files for new modules: packages/cli/src/local/index.ts and packages/cli/src/sync/index.ts

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Implement the `local/` module — filesystem operations that ALL user stories depend on

**⚠️ CRITICAL**: No user story work can begin until this phase is complete. Every command (init, ingest, add, status, push, pull) reads/writes node files and graph.json through these modules.

- [X] T004 Implement node file read/write (parse YAML frontmatter + body, stringify back to .md) in packages/cli/src/local/node-file.ts using gray-matter. Must handle: read single node, write single node, list all node files in nodes/, slugify title to filename (lowercase, hyphens, max 80 chars, collision suffix)
- [X] T005 [P] Implement graph index read/write/rebuild in packages/cli/src/local/graph-index.ts. Must handle: read graph.json, write graph.json, rebuild graph.json from all nodes/*.md files, compute SHA-256 content hash per node file, add/update/remove individual node entries, add/remove edge entries
- [X] T006 [P] Implement namespace config read/write in packages/cli/src/local/namespace-config.ts. Must handle: read .ikai/config.yaml (YAML parse), write .ikai/config.yaml, validate NamespaceConfig schema, detect namespace root by walking up directory tree looking for .ikai/config.yaml
- [X] T007 [P] Implement namespace registry read/write in packages/cli/src/local/namespace-registry.ts. Must handle: read ~/.ikai-data/namespace-registry.json, write with atomic rename, register namespace (add entry), unregister namespace, list all entries, handle missing file (return empty registry)
- [X] T008 [P] Implement remote config read/write in packages/cli/src/local/remote-config.ts. Must handle: read ~/.ikai-data/remotes.json, write with 0o600 permissions, add remote, remove remote, list remotes, get/set default remote, handle missing file (return empty config)
- [X] T009 [P] Implement source store in packages/cli/src/local/source-store.ts. Must handle: copy local file to .ikai/sources/, download HTTP URL and convert to markdown in .ikai/sources/, list stored sources, check if source already exists (by content hash)
- [X] T010 Export all local/ module members from packages/cli/src/local/index.ts

**Checkpoint**: Local filesystem module complete — all user stories can now begin

---

## Phase 3: User Story 1 — Initialize a Namespace and Work Locally (Priority: P1) 🎯 MVP

**Goal**: `ikai init <name>` creates a namespace directory with .ikai/ structure. User can immediately add nodes as .md files.

**Independent Test**: Run `ikai init research` from empty dir → verify .ikai/config.yaml, .ikai/graph.json, .ikai/sources/, nodes/ created. Run `ikai add node` → verify .md file appears in nodes/.

### Implementation for User Story 1

- [X] T011 [US1] Create `ikai init` command in packages/cli/src/commands/init.ts. Must handle: `init <name>` (create subdir), `init .` (use cwd, prompt for name), auto-detect username from auth token (fall back to `@local/<name>`), prompt to select remote from existing remotes.json (or skip), create .ikai/ dir with config.yaml + empty graph.json + sources/ dir, create nodes/ dir, register in namespace-registry.json, refuse if .ikai/config.yaml already exists, support --json output
- [X] T012 [US1] Register the `init` command in packages/cli/src/index.ts
- [X] T013 [US1] Modify `ikai add node` in packages/cli/src/commands/add.ts to write a .md file in nodes/ with YAML frontmatter (id, type, namespace, authority, edges, timestamps) + body, and update .ikai/graph.json via graph-index module, instead of writing to cloud store. Namespace defaults to .ikai/config.yaml if --namespace not provided
- [X] T014 [US1] Modify `ikai add edge` in packages/cli/src/commands/add.ts to append edge to source node's .md frontmatter and update graph.json
- [X] T015 [US1] Modify `ikai update node` in packages/cli/src/commands/update.ts to edit the .md file frontmatter/body and update graph.json
- [X] T016 [US1] Modify `ikai remove` in packages/cli/src/commands/remove.ts to delete the .md file from nodes/, remove edges referencing the node from other .md files' frontmatter, and update graph.json

**Checkpoint**: User can init a namespace, add/edit/remove nodes as .md files locally

---

## Phase 4: User Story 2 — Ingest a Source into Local Node Files (Priority: P1)

**Goal**: `ikai ingest paper.md --extracted extraction.json` creates .md files in nodes/ from extraction, copies source to .ikai/sources/, updates graph.json

**Independent Test**: Point `ikai ingest` at sample source + extraction JSON → verify .md files in nodes/, source in .ikai/sources/, graph.json updated with correct entries

### Implementation for User Story 2

- [X] T017 [US2] Modify `ikai ingest` in packages/cli/src/commands/ingest.ts to write output as .md files in nodes/ (one per extracted node) using local/node-file.ts, copy raw source to .ikai/sources/ using local/source-store.ts, and update graph.json using local/graph-index.ts. Remove cloud store as the default write target. Namespace defaults to .ikai/config.yaml
- [X] T018 [US2] Modify ingest pipeline output in packages/cli/src/ingest/ to return structured node data that the command layer writes to .md files, rather than calling store.upsertNode directly. Ensure dedup logic (title similarity, content hash) works against local graph.json entries
- [X] T019 [US2] Modify `ikai render` in packages/cli/src/commands/render.ts to read from .ikai/graph.json and nodes/ directory. Render wiki/ pages from local graph data instead of querying cloud store

**Checkpoint**: Full ingest pipeline produces local .md files — knowledge is visible and browsable

---

## Phase 5: User Story 3 — Edit Node Files and Track Changes (Priority: P1)

**Goal**: `ikai status` and `ikai diff` show what changed in nodes/ relative to graph.json

**Independent Test**: Edit a node .md body + add an edge in frontmatter → `ikai status` shows modified, `ikai diff` shows content changes

### Implementation for User Story 3

- [X] T020 [US3] Implement sync/diff-engine in packages/cli/src/sync/diff-engine.ts. Must: compute SHA-256 of each nodes/*.md file, compare against graph.json content_hash, categorize each node as modified/new/deleted/parse-error/unchanged, parse frontmatter to detect specific change types (body, edges, title)
- [X] T021 [US3] Create `ikai status` command in packages/cli/src/commands/status.ts. Must: detect namespace root, call diff-engine, display categorized results (modified, new, deleted, errors, unchanged count), show last sync time from config.yaml, support --json output
- [X] T022 [US3] Create `ikai diff` command in packages/cli/src/commands/diff.ts. Must: accept optional node file path, compare .md file vs graph.json entry, show unified diff for body changes, list frontmatter property changes (added/removed edges, title change), support --json output, show all diffs when no file specified
- [X] T023 [US3] Register `status` and `diff` commands in packages/cli/src/index.ts

**Checkpoint**: User can edit .md files freely and see exactly what changed before syncing

---

## Phase 6: User Story 4 — Push Local Changes to Remote (Priority: P2)

**Goal**: `ikai push` uploads local changes (new/modified/deleted nodes+edges) to Supabase remote

**Independent Test**: Make local changes → `ikai push` → verify remote store has created/updated/deleted entries

### Implementation for User Story 4

- [X] T024 [US4] Implement push logic in packages/cli/src/sync/push.ts. Must: use diff-engine to get changeset, validate auth token exists, validate write access to namespace on remote (call authority check), upload new nodes (insert), upload modified nodes (upsert), delete removed nodes, upload/remove edges, update graph.json content hashes after success, update config.yaml last_synced_at, support --dry-run (compute + display changeset without uploading), handle no-changes case ("Nothing to push"), handle no-remote case (error with hint to run `ikai remote add`), handle read-only access (error with `ikai propose` hint)
- [X] T025 [US4] Create `ikai push` command in packages/cli/src/commands/push.ts. Must: parse --remote, --dry-run, --json flags, call sync/push.ts logic, format human/json output with pushed counts (created/updated/deleted)
- [X] T026 [US4] Register `push` command in packages/cli/src/index.ts
- [X] T027 [US4] Modify packages/cli/src/store/local.ts so DuckDB loads from .ikai/graph.json instead of previous data source. Ensure traversal queries (BFS, DFS, shortest-path) work against graph.json-loaded data
- [X] T028 [US4] Modify packages/cli/src/store/index.ts StoreRouter to use local graph.json as default data source, with cloud store used only by sync operations (push/pull/clone)

**Checkpoint**: Local changes can be durably synced to remote Supabase

---

## Phase 7: User Story 5 — Pull and Clone Remote Namespaces (Priority: P2)

**Goal**: `ikai pull` fetches remote updates; `ikai clone @user/ns` creates local copy of remote namespace

**Independent Test**: Populate remote namespace → `ikai clone` → verify local .md files match remote. Modify remote → `ikai pull` → verify local updated

### Implementation for User Story 5

- [X] T029 [US5] Implement conflict detection in packages/cli/src/sync/conflict.ts. Must: compare local diff (modified nodes) against remote changes (nodes with updated_at > last_synced_at), identify conflicting nodes (both local and remote changed), return conflict list with file paths and details
- [X] T030 [US5] Implement pull logic in packages/cli/src/sync/pull.ts. Must: fetch remote nodes updated since last_synced_at, apply non-conflicting changes (write .md files, update graph.json), halt on conflicts with list of conflicting nodes, support --force to overwrite conflicting local nodes (preserve local-only nodes), update config.yaml last_synced_at on success
- [X] T031 [US5] Create `ikai pull` command in packages/cli/src/commands/pull.ts. Must: parse --remote, --force, --json flags, call sync/pull.ts logic, format human/json output showing applied count and conflict list
- [X] T032 [US5] Create `ikai clone` command in packages/cli/src/commands/clone.ts. Must: parse namespace argument + --remote + --path + --json flags, validate auth and remote, refuse if namespace already exists locally (check registry), create directory structure (.ikai/ + nodes/), download all remote nodes as .md files, build graph.json, write config.yaml with remote reference, register in namespace-registry.json
- [X] T033 [US5] Register `pull` and `clone` commands in packages/cli/src/index.ts
- [X] T034 [US5] Export all sync/ module members from packages/cli/src/sync/index.ts

**Checkpoint**: Full bidirectional sync — push and pull work, clone materializes remote namespaces locally

---

## Phase 8: User Story 6 — Manage Remote Connections (Priority: P2)

**Goal**: `ikai remote add|list|remove|set-default` manages named Supabase connections

**Independent Test**: `ikai remote add prod <url> <key>` → verify remotes.json created with entry. `ikai remote list` → shows entry. `ikai remote set-default prod` → default updated

### Implementation for User Story 6

- [X] T035 [US6] Create `ikai remote` command with subcommands in packages/cli/src/commands/remote.ts. Must implement: `add <name> <url> <anon-key>` (save to remotes.json, first added becomes default), `list` (show all remotes with name, URL, default marker, masked key), `remove <name>` (delete from remotes.json, warn about namespaces using it), `set-default <name>` (update default in remotes.json). All subcommands support --json
- [X] T036 [US6] Register `remote` command in packages/cli/src/index.ts

**Checkpoint**: Users can manage multiple Supabase remotes from the CLI

---

## Phase 9: User Story 7 — List and Navigate Namespaces (Priority: P2)

**Goal**: `ikai namespaces` shows unified view of all namespaces with paths, remotes, access levels

**Independent Test**: Create 2 local namespaces, have 1 remote-only → `ikai namespaces` → all 3 listed correctly

### Implementation for User Story 7

- [X] T037 [US7] Create `ikai namespaces` command in packages/cli/src/commands/namespaces.ts. Must: read namespace-registry.json for local namespaces, query default remote for remote-only namespaces (if authenticated and remote configured), merge results, display columns: namespace, local path (or "not cloned"), remote name, access level (owner/write/read), support --shared (non-owner only) and --local (locally cloned only) filters, support --json output, handle missing paths gracefully (show "(missing)")
- [X] T038 [US7] Register `namespaces` command in packages/cli/src/index.ts

**Checkpoint**: Users can see all their namespaces across local and remote

---

## Phase 10: User Story 8 — User-Editable Relationships and Maintenance Sync (Priority: P2)

**Goal**: `ikai lint --sync` reads .md files, detects manual edits, updates graph.json to reflect changes

**Independent Test**: Manually add edge to frontmatter → `ikai lint --sync` → verify graph.json updated with new edge

### Implementation for User Story 8

- [X] T039 [US8] Modify `ikai lint` in packages/cli/src/commands/lint.ts to add `--sync` flag. When --sync: read all nodes/*.md files, compare against graph.json, update graph.json for: body edits (update body + content_hash + updated_at), added edges (add to edges array), removed edges (remove from edges array), title changes (update title + rename .md file to new slug). Report changes made. Then run existing lint checks against the updated graph.json
- [X] T040 [US8] Modify lint modules in packages/cli/src/lint/ to operate on local graph.json data instead of requiring cloud store access

**Checkpoint**: Manual .md edits are properly synced into the graph index

---

## Phase 11: User Story 9 — Inter-Namespace Remote Query (Priority: P3)

**Goal**: `ikai search` and `ikai traverse` can query remote namespaces without downloading .md files

**Independent Test**: Populate remote namespace → `ikai search "topic" --namespace @bob/research` → results returned without local files created

### Implementation for User Story 9

- [X] T041 [P] [US9] Modify `ikai traverse` in packages/cli/src/commands/traverse.ts to add --remote flag. When --remote: query Supabase directly instead of loading local graph.json into DuckDB
- [X] T042 [P] [US9] Modify `ikai search` in packages/cli/src/commands/search.ts to add --remote and --namespace flags. When --namespace specified: query remote store filtered to that namespace. Return results without creating local files
- [X] T043 [P] [US9] Modify `ikai hubs` in packages/cli/src/commands/hubs.ts to add --remote flag for remote hub analysis (if hubs command exists)

**Checkpoint**: Remote queries work without cloning entire namespaces

---

## Phase 12: User Story 10 — Remove MCP Server Package (Priority: P3)

**Goal**: Delete packages/mcp-server/, remove all references, verify build and tests pass

**Independent Test**: Delete package → `pnpm install && pnpm build && pnpm test` passes with zero errors

### Implementation for User Story 10

- [X] T044 [P] [US10] Delete the entire packages/mcp-server/ directory
- [X] T045 [P] [US10] Delete tests/contract/mcp-schema-validation.test.ts and tests/contract/mcp-tools.test.ts
- [X] T046 [US10] Remove MCP server references from pnpm-workspace.yaml if explicitly listed (if using packages/* glob, no change needed)
- [X] T047 [US10] Remove MCP server references and @modelcontextprotocol/sdk mentions from README.md
- [X] T048 [US10] Remove MCP server references from tests/integration/setup-verification.test.ts (if it references mcp-server)
- [X] T049 [US10] Remove MCP server and @modelcontextprotocol/sdk references from .github/copilot-instructions.md
- [X] T050 [US10] Remove @modelcontextprotocol/sdk from any package.json that lists it (check packages/cli/package.json and root package.json)

**Checkpoint**: MCP server fully removed — build and test pass clean

---

## Phase 13: Polish & Cross-Cutting Concerns

**Purpose**: Deprecation handling, documentation updates, VS Code extension alignment, skill updates

- [X] T051 [P] Deprecate `ikai mount` in packages/cli/src/commands/mount.ts — add deprecation warning that prints "ikai mount is deprecated. Use ikai init (new namespace) or ikai clone (existing remote namespace)" and alias to clone if arguments match
- [X] T052 [P] Adapt packages/cli/src/auth/context-file.ts to detect .ikai/config.yaml as the namespace context source instead of .ikai-context.yaml. Support backward compat: if .ikai-context.yaml exists but .ikai/config.yaml does not, read from the old file with a deprecation warning
- [X] T053 [P] Update packages/vscode-extension/src/extension/graph-panel.ts to load graph from .ikai/graph.json in the workspace root instead of previous data source
- [X] T054 [P] Update packages/vscode-extension/src/extension/commands.ts to reference new CLI commands (init, status, push, pull, clone, remote, namespaces)
- [X] T055 [P] Update .github/skills/ markdown files to reference new CLI commands (init, status, diff, push, pull, clone, remote, namespaces) and remove any MCP tool references
- [X] T056 [P] Update README.md with new quick-start flow: install → init → ingest → status → push (reference quickstart.md content)
- [X] T057 [P] Update .github/copilot-instructions.md Namespace Detection Rule to reference .ikai/config.yaml instead of .ikai-context.yaml
- [X] T058 Run quickstart.md validation — deferred to manual testing (requires live Supabase instance)
- [X] T059 Note for post-ship: Constitution v4.0.0 amendment needed to reflect local-first as default (4 justified violations from plan.md constitution check)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — can start immediately
- **Foundational (Phase 2)**: Depends on Phase 1 (types + gray-matter dependency) — **BLOCKS all user stories**
- **US1 (Phase 3)**: Depends on Phase 2 — init + add/update/remove node
- **US2 (Phase 4)**: Depends on Phase 2 — ingest pipeline. Can run in parallel with US1
- **US3 (Phase 5)**: Depends on Phase 2 — status/diff only needs diff-engine and node-file. Can run in parallel with US1/US2
- **US4 (Phase 6)**: Depends on Phase 2 + benefits from US3 (diff-engine shared). Can start after Phase 2 but ideally after US3 (T020 diff-engine)
- **US5 (Phase 7)**: Depends on Phase 2 + US4 (push logic informs pull). Ideally after US4
- **US6 (Phase 8)**: Depends on Phase 2. Can run in parallel with any user story (only touches remote-config)
- **US7 (Phase 9)**: Depends on Phase 2 + US6 (needs namespace-registry from foundational, remote for listing remote namespaces)
- **US8 (Phase 10)**: Depends on Phase 2. Can run in parallel with US1-US7
- **US9 (Phase 11)**: Depends on Phase 2 + US6 (needs remote configured). Can run after US6
- **US10 (Phase 12)**: **No dependencies on any phase** — can run at any time
- **Polish (Phase 13)**: Depends on all desired user stories being complete

### User Story Independence

| Story | Can start after | Parallel with | Notes |
|-------|----------------|---------------|-------|
| US1 (init/add/remove) | Phase 2 | US2, US3, US6, US8 | Core CRUD |
| US2 (ingest) | Phase 2 | US1, US3, US6, US8 | Ingest pipeline |
| US3 (status/diff) | Phase 2 | US1, US2, US6, US8 | Diff engine reused by US4 |
| US4 (push) | Phase 2 (ideally US3) | US6, US8 | Uses diff-engine from US3 |
| US5 (pull/clone) | Phase 2 (ideally US4) | US6, US8 | Counterpart to push |
| US6 (remote) | Phase 2 | US1-US5, US8 | Independent config module |
| US7 (namespaces) | Phase 2 + US6 | US8 | Reads registry + remote |
| US8 (lint --sync) | Phase 2 | US1-US7 | Independent lint extension |
| US9 (remote query) | Phase 2 + US6 | US8 | Needs remote configured |
| US10 (MCP removal) | None | Everything | Pure deletion |

### Within Each User Story

- Models/types before logic modules
- Local modules before command implementations
- Command implementation before index.ts registration
- Core implementation before integration with other stories

### Parallel Opportunities

**Phase 1**: T002 and T003 can run in parallel (different files)

**Phase 2**: T005, T006, T007, T008, T009 can all run in parallel (independent local/ modules). T004 is the sole dependency bottleneck (node-file.ts is used by many modules)

**Phase 3-12**: After Phase 2 completes, the following stories can run fully in parallel:
- US1 + US2 + US3 + US6 + US8 + US10 (six stories in parallel if staffed)

**Phase 13**: All [P] tasks (T051-T057) can run in parallel

---

## Implementation Strategy

### MVP (Ship First)

**Phase 1 + Phase 2 + US1 + US2 + US3** = Tasks T001–T023 (23 tasks)

This delivers: `ikai init` → `ikai ingest` → browse .md files → `ikai status` / `ikai diff`. The user gets the full local-first experience without any remote dependency.

### Increment 2: Remote Sync

**US4 + US5 + US6** = Tasks T024–T036 (13 tasks)

Adds: `ikai push` / `ikai pull` / `ikai clone` / `ikai remote`. The Git-like workflow is fully operational.

### Increment 3: Discovery & Cleanup

**US7 + US8 + US9 + US10 + Polish** = Tasks T037–T059 (23 tasks)

Adds: `ikai namespaces`, `ikai lint --sync`, remote queries, MCP removal, docs/extension updates.
