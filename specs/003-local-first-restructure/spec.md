# Feature Specification: Local-First Restructure

**Feature Branch**: `003-local-first-restructure`  
**Created**: 2026-04-11  
**Status**: Draft  
**Input**: User description: "Local-first restructure with .ikai directory convention, node-per-file .md format, Git-like push/pull/clone/status operations, optional Supabase remote, namespace directory mapping, removal of MCP server, and skill-driven agent interaction"

## Clarifications

### Session 2026-04-11

- Q: Should both cloud and local be concurrent sources of truth? → A: No. At any given time the user has exactly one source of truth — either local or remote. They can switch modes by importing/exporting, but there is never dual-master sync. Local-first is the default; remote is opt-in via `ikai remote add`.
- Q: Should Supabase run as a background process bundled with the CLI? → A: No. DuckDB (already an embedded dependency) serves as the local query engine — zero setup, in-process. Supabase is a hosted remote the user connects to via `ikai remote add`. No local Supabase process needed.
- Q: Where do node .md files live relative to the .ikai directory? → A: Node `.md` files live in `nodes/` at the namespace directory root (visible in editor sidebar). Hidden machinery (config, graph index, raw sources) lives inside `.ikai/`. This mirrors the `.git/` vs working-tree convention.
- Q: Should namespace creation happen through skills or CLI? → A: CLI only. `ikai init` is the sole entry point for creating a namespace. Skills orchestrate ingest/query/maintenance but do not create namespaces.
- Q: Should the MCP server be retained alongside skills? → A: No. The MCP server (`packages/mcp-server/`) is pure passthrough — every tool just spawns `ikai <command> --json`. Skills calling CLI directly are strictly better: no config, works with any agent, no separate process. Drop the MCP server entirely.
- Q: Can users query remote namespaces without downloading .md files? → A: Yes. `ikai search` and `ikai traverse` can hit the remote API directly when a remote is configured. Users only clone/pull when they want the `.md` files locally for reading or editing.
- Q: How should raw source documents be stored? → A: Raw sources are stored as local files in `.ikai/sources/` (converted to markdown if necessary). The database stores only metadata: original URL or path, content hash, title. For HTTP links, the CLI downloads and converts to `.md` locally.
- Q: What happens when a user pushes to a namespace they only have read access to? → A: Push is rejected with a clear error message and a hint to use `ikai propose` instead, which creates a proposal node in the user's own namespace with a `proposes_change_to` edge pointing at the target namespace's node.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Initialize a Namespace and Work Locally (Priority: P1)

A developer installs ikai and wants to start building a knowledge base immediately — no cloud accounts, no database setup. They run a single init command, and a namespace directory is created with the `.ikai/` structure ready to go. They can immediately start ingesting sources and creating nodes. Everything works offline, stored as readable `.md` files they can browse in their editor.

**Why this priority**: This is the gateway experience. If a user cannot get started in under 60 seconds without external dependencies, they will abandon the tool. Every other capability depends on a local namespace existing.

**Independent Test**: Can be fully tested by running `ikai init research` from an empty directory and verifying the correct directory structure is created, config file contains the namespace name, and subsequent `ikai add node` creates a `.md` file in `nodes/`.

**Acceptance Scenarios**:

1. **Given** an authenticated user in an empty directory, **When** they run `ikai init research`, **Then** a `research/` directory is created containing `.ikai/config.yaml`, `.ikai/graph.json`, `.ikai/sources/`, and `nodes/`, with config reflecting the namespace `@<username>/research`.
2. **Given** an authenticated user inside an existing project directory, **When** they run `ikai init .`, **Then** the system prompts for a namespace name, creates `.ikai/` and `nodes/` in the current directory, and maps the current directory to the namespace without creating a new parent directory.
3. **Given** a user who has not run `ikai auth login`, **When** they run `ikai init research`, **Then** the system creates the namespace with a local-only placeholder identity and warns that push/pull requires authentication.
4. **Given** a namespace directory already exists at the target path, **When** the user runs `ikai init research`, **Then** the system refuses with an error: "Directory 'research' already exists. Use `ikai init .` from inside it, or choose a different name."

---

### User Story 2 - Ingest a Source into Local Node Files (Priority: P1)

A user has a document (paper, article, notes) they want to process into their knowledge base. They run the ingest command pointing to the source file and an extraction JSON. Instead of writing directly to a remote database, the system creates individual `.md` files in `nodes/` — one per extracted concept/claim — with YAML frontmatter containing all metadata and edges. The raw source is copied into `.ikai/sources/`. The graph index (`graph.json`) is updated. Everything happens locally.

**Why this priority**: Ingestion is the primary way knowledge enters the system. If the result is invisible (hidden in a database), the user has no tangible sense of progress. Node files as `.md` make the knowledge base browsable, editable, and real.

**Independent Test**: Can be fully tested by pointing `ikai ingest` at a sample markdown file with a corresponding extraction JSON and verifying that `.md` files appear in `nodes/`, the source is copied to `.ikai/sources/`, and `graph.json` is updated with correct node and edge entries.

**Acceptance Scenarios**:

1. **Given** an initialized namespace directory, **When** the user runs `ikai ingest paper.md --extracted extraction.json`, **Then** one `.md` file is created in `nodes/` for each proposed node in the extraction, each file contains YAML frontmatter with `id`, `type`, `namespace`, `authority`, `sources`, `edges`, and timestamps, the body below the frontmatter contains the node's content, the raw source is copied to `.ikai/sources/paper.md`, and `.ikai/graph.json` is updated with all new nodes and edges.
2. **Given** an existing node with title "KG-Guided Expansion" and a new source that also discusses KG-guided expansion, **When** the user runs ingest with the new source, **Then** the dedup process identifies the match, the existing `.md` file is updated with merged content and additional sources, and no duplicate file is created.
3. **Given** an extraction with cross-graph edges (referencing existing node IDs), **When** the user runs ingest, **Then** edges are added to the frontmatter of both the new node's `.md` file and reflected in `graph.json`.

---

### User Story 3 - Edit Node Files and Track Changes (Priority: P1)

A user opens their namespace directory in VS Code and reads through their node files. They notice a claim that needs updating and a relationship that's missing. They edit the `.md` file body directly, and add an edge entry to the YAML frontmatter. Later, they run `ikai status` to see what changed and `ikai diff` to review the specifics before pushing.

**Why this priority**: The entire value proposition of node-per-file is that users can edit their knowledge directly. Without status/diff, they're editing blind — they can't tell what's changed or confirm their edits will be picked up.

**Independent Test**: Can be fully tested by modifying a node `.md` file's body text and frontmatter edges, then running `ikai status` and `ikai diff` to verify the changes are detected and reported accurately.

**Acceptance Scenarios**:

1. **Given** a namespace with 15 nodes, and the user has edited the body of 2 node files and added an edge to 1 node's frontmatter, **When** they run `ikai status`, **Then** the output lists the 2 modified nodes (body changed), the 1 modified node (edge added), and the 12 unchanged nodes.
2. **Given** a user has created a new `.md` file in `nodes/` manually (with valid frontmatter), **When** they run `ikai status`, **Then** the new file appears as "New (untracked)" and `ikai push` will create it in the remote.
3. **Given** a user has deleted a `.md` file from `nodes/`, **When** they run `ikai status`, **Then** the deleted node appears as "Deleted locally" with a warning that pushing will remove it from the remote.
4. **Given** a modified node file, **When** the user runs `ikai diff nodes/kg-guided-expansion.md`, **Then** the output shows the old vs new body content and any frontmatter changes (added/removed edges, updated title).

---

### User Story 4 - Push Local Changes to Remote (Priority: P2)

A user has been working locally — ingesting sources, editing nodes, adding relationships. They want to persist their work to the shared remote so it's backed up and accessible to collaborators. They run `ikai push` and the system identifies all local changes, validates the user has write access to the target namespace, and syncs the changes to the remote store.

**Why this priority**: Push is what makes local work durable and collaborative. Without it, the knowledge base is trapped on one machine. It's P2 because local-only mode is fully functional without it — push adds durability and sharing.

**Independent Test**: Can be fully tested by making local changes, running `ikai push`, and verifying that the remote store reflects all created, updated, and deleted nodes/edges. Can also test the access-denied case by pushing to a read-only namespace.

**Acceptance Scenarios**:

1. **Given** a namespace with a configured remote and 3 locally modified nodes, **When** the user runs `ikai push`, **Then** the system uploads the 3 changed nodes to the remote, updates remote edges to match local frontmatter, and reports "Pushed 3 nodes (2 updated, 1 new) to @alice/research".
2. **Given** a locally deleted node, **When** the user runs `ikai push`, **Then** the node and its connected edges are removed from the remote store, and the push report includes "1 deleted".
3. **Given** a user with read-only access to `@bob/distributed-systems`, **When** they run `ikai push` from that namespace's directory, **Then** the push fails with: "Error: No write access to @bob/distributed-systems. Use `ikai propose` to suggest changes instead."
4. **Given** no remote configured for the namespace, **When** the user runs `ikai push`, **Then** the system fails with: "No remote configured. Run `ikai remote add <name> <url> <key>` first."
5. **Given** the user is not authenticated, **When** they run `ikai push`, **Then** the system fails with: "Not authenticated. Run `ikai auth login` first."

---

### User Story 5 - Pull and Clone Remote Namespaces (Priority: P2)

A user wants to get a copy of a remote namespace — either their own (syncing across machines) or someone else's (shared by a colleague). They run `ikai clone @bob/distributed-systems` and the namespace materializes as a local directory with all nodes as `.md` files. For an existing local namespace, they run `ikai pull` to fetch updates from the remote.

**Why this priority**: Clone/pull is the counterpart to push. Together they enable the Git-like workflow that makes ikai collaborative. P2 because a single user working locally doesn't need clone/pull — it becomes critical only when crossing machines or collaborating.

**Independent Test**: Can be fully tested by populating a remote namespace with known nodes/edges, running `ikai clone`, and verifying the local directory structure and `.md` file contents match the remote state exactly.

**Acceptance Scenarios**:

1. **Given** a remote namespace `@bob/distributed-systems` with 47 nodes that the user has read access to, **When** they run `ikai clone @bob/distributed-systems`, **Then** a `distributed-systems/` directory is created with `.ikai/config.yaml`, `.ikai/graph.json`, `.ikai/sources/`, `nodes/` containing 47 `.md` files, and config reflecting the remote source and access level.
2. **Given** a previously cloned namespace where the remote has 5 new nodes and 2 updated nodes since last pull, **When** the user runs `ikai pull` from the namespace directory, **Then** 5 new `.md` files are created, 2 existing files are updated, graph.json is refreshed, and the output reports "Pulled 7 changes (5 new, 2 updated)".
3. **Given** a namespace with local modifications and incoming remote changes to different nodes, **When** the user runs `ikai pull`, **Then** non-conflicting remote changes are applied, and the local modifications are preserved.
4. **Given** a namespace with local modifications to a node that also changed remotely, **When** the user runs `ikai pull`, **Then** the pull halts with a conflict notice listing the conflicting nodes, and the user is advised to resolve manually or use `ikai pull --force` to overwrite local changes with remote state.
5. **Given** a user with no access to `@alice/private`, **When** they run `ikai clone @alice/private`, **Then** the clone fails with: "Access denied to namespace @alice/private."

---

### User Story 6 - Manage Remote Connections (Priority: P2)

A user wants to connect their local namespaces to a remote store for syncing. They add a named remote connection (pointing to a Supabase instance), and can list, remove, or switch between multiple remotes. The remote configuration is stored globally so it can be reused across namespaces.

**Why this priority**: Remote management is the prerequisite for push/pull/clone. Without it, the tool stays local-only. P2 because local-only is a valid use case, but most users will eventually want sync.

**Independent Test**: Can be fully tested by running `ikai remote add`, verifying it appears in `ikai remote list`, assigning it to a namespace, and confirming push/pull uses the correct remote.

**Acceptance Scenarios**:

1. **Given** a user with a Supabase instance, **When** they run `ikai remote add prod <supabase-url> <anon-key>`, **Then** the remote is saved to the global config with the name "prod" and marked as the default remote.
2. **Given** multiple saved remotes, **When** the user runs `ikai remote list`, **Then** all remotes are listed with their names, URLs, and which is the default.
3. **Given** a remote named "staging", **When** the user runs `ikai remote remove staging`, **Then** the remote is removed from global config. Any namespace pointing to it shows a warning on next status.
4. **Given** a namespace with no remote assigned, **When** the user runs `ikai remote set-default prod` followed by `ikai push`, **Then** the namespace uses the default remote for sync.

---

### User Story 7 - List and Navigate Namespaces (Priority: P2)

A user has multiple namespaces — some they own, some shared with them, some only on the remote. They run `ikai namespaces` to see a unified view of all namespaces with their local directory paths, remote status, and access levels. This gives them orientation across their entire knowledge base.

**Why this priority**: As users accumulate namespaces, they need a way to find and manage them. This is the "ls" equivalent for the knowledge graph — basic but essential for daily use.

**Independent Test**: Can be fully tested by creating 2 local namespaces, having 1 remote-only namespace shared by another user, and running `ikai namespaces` to verify all 3 appear with correct paths, remotes, and access levels.

**Acceptance Scenarios**:

1. **Given** a user who owns `@alice/research` (local at `~/research/`) and `@alice/code` (local at `~/projects/myapp/`), has read access to `@bob/distributed-systems` (cloned at `~/distributed-systems/`), and write access to `@core/frontend` (not cloned), **When** they run `ikai namespaces`, **Then** all 4 namespaces are listed with columns: namespace, local path (or "not cloned"), remote name, and access level (owner/write/read).
2. **Given** the `--shared` flag, **When** the user runs `ikai namespaces --shared`, **Then** only namespaces where the user is not the owner are listed.
3. **Given** the `--local` flag, **When** the user runs `ikai namespaces --local`, **Then** only namespaces with a local directory are listed.

---

### User Story 8 - User-Editable Relationships and Maintenance Sync (Priority: P2)

A user reads through their node files and realizes two concepts are connected but have no edge between them. They open one of the `.md` files and add an edge entry to the YAML frontmatter. Later, they run the maintenance skill (or `ikai lint`), which reads all `.md` files, detects the manually added edge, and updates `graph.json` to reflect it. The maintenance process also detects if a node body was edited and syncs the change into the graph index.

**Why this priority**: This closes the loop on the "editable knowledge" promise. Without maintenance sync, manual edits to `.md` files are cosmetic — they don't actually update the graph. P2 because auto-sync from file changes is an enhancement over the base CLI-driven workflow.

**Independent Test**: Can be fully tested by manually adding an edge to a node's YAML frontmatter, running `ikai lint --sync`, and verifying `graph.json` now contains the new edge.

**Acceptance Scenarios**:

1. **Given** a node `.md` file where the user manually added an edge `- to: <some-id>, type: supports, weight: 0.8` to the frontmatter, **When** `ikai lint --sync` runs, **Then** `graph.json` is updated to include the new edge, and the lint report notes "1 edge added from manual edit".
2. **Given** a node `.md` file where the user changed the body text, **When** `ikai lint --sync` runs, **Then** `graph.json` is updated with the new body content and an updated `updated_at` timestamp.
3. **Given** a node `.md` file where the user changed the `title` in frontmatter, **When** `ikai lint --sync` runs, **Then** `graph.json` reflects the new title and the `.md` filename is updated to match the new slug.
4. **Given** a user removed an edge from a node's frontmatter, **When** `ikai lint --sync` runs, **Then** the edge is removed from `graph.json` and the lint report notes "1 edge removed from manual edit".

---

### User Story 9 - Inter-Namespace Remote Query (Priority: P3)

A user wants to search for a concept in a colleague's namespace without downloading all their nodes. They run `ikai search "knowledge graphs" --namespace @bob/research` and the query hits the remote API directly, returning matching nodes with titles, types, and summaries. For deeper exploration, they can use `ikai traverse --remote` to walk the graph structure on the server side.

**Why this priority**: This enables lightweight cross-namespace knowledge discovery. P3 because the core workflow (local ingest, edit, push/pull) works without it, and users who need deep collaboration will likely clone the namespace anyway.

**Independent Test**: Can be fully tested by populating a remote namespace with known nodes, running `ikai search` with a matching query and the `--namespace` flag, and verifying results are returned without any local `.md` files being created.

**Acceptance Scenarios**:

1. **Given** a configured remote and a namespace `@bob/research` the user has read access to, **When** they run `ikai search "knowledge graphs" --namespace @bob/research`, **Then** matching nodes are returned with title, type, snippet, and node ID — without creating any local files.
2. **Given** a configured remote and a node ID in `@bob/research`, **When** the user runs `ikai traverse --from <node-id> --bfs --depth 2 --remote`, **Then** the traversal runs against the remote store and returns the node neighbourhood.
3. **Given** no remote configured, **When** the user runs a search with `--namespace`, **Then** the command fails with: "No remote configured. Run `ikai remote add` first."

---

### User Story 10 - Remove MCP Server Package (Priority: P3)

The MCP server (`packages/mcp-server/`) is a pure passthrough layer — every tool just spawns `ikai <command> --json` as a subprocess. Skills calling CLI directly provide the same functionality with zero configuration overhead, no separate process to manage, and compatibility with any AI agent that has terminal access. The MCP server package, its tests, and all references are removed from the codebase.

**Why this priority**: This is cleanup work that reduces maintenance burden and attack surface. P3 because the MCP server doesn't block any new functionality — it's inert. But removing it early prevents it from becoming an undocumented dependency.

**Independent Test**: Can be fully tested by removing the package, running the full test suite, building all remaining packages, and verifying no imports, configs, or docs reference the removed package.

**Acceptance Scenarios**:

1. **Given** the current codebase, **When** `packages/mcp-server/` is deleted, the workspace config removes mcp-server, and all references in README, tests, and specs are updated, **Then** `pnpm install && pnpm build && pnpm test` passes with zero errors.
2. **Given** the existing skills in `.github/skills/`, **When** the MCP server is removed, **Then** all skill files continue to function because they instruct agents to call `ikai` CLI commands directly — they never referenced MCP tools.

---

### Edge Cases

- What happens when `ikai init` is run inside an existing `.ikai/` directory? → Refuse with "This directory is already an ikai namespace."
- What happens when `graph.json` is corrupted or deleted? → Rebuild it from the `.md` files in `nodes/`. The `.md` files are the source of truth; `graph.json` is a derived index.
- What happens when a node `.md` file has invalid YAML frontmatter? → `ikai status` and `ikai lint` report it as a parse error with the file path and line number. The node is excluded from push until fixed.
- What happens when two node `.md` files have the same `id` in their frontmatter? → `ikai lint` flags this as a critical error. Push is blocked until resolved.
- What happens when a user runs `ikai push` with no changes? → The system reports "Nothing to push. Local and remote are in sync."
- What happens when the remote is unreachable during push? → The push fails with a connection error. No partial state is left. All local files remain unchanged.
- What happens when `ikai pull --force` is used and there are local-only nodes (never pushed)? → Local-only nodes are preserved. `--force` only overwrites nodes that exist on both local and remote with conflicting changes. It does not delete local-only content.
- What happens when a user manually creates a `.md` file in `nodes/` without a valid `id` in frontmatter? → `ikai status` reports it as "New (needs ID)". On push, the CLI generates a UUID and updates the frontmatter before uploading.
- What happens when `ikai clone` targets a namespace the user already has locally? → Refuse with: "Namespace @bob/research already exists at ~/distributed-systems/. Use `ikai pull` to update it."

## Requirements *(mandatory)*

### Functional Requirements

#### Namespace Lifecycle

- **FR-001**: The system MUST provide `ikai init <name>` to create a new namespace as a directory at `<cwd>/<name>/` containing `.ikai/config.yaml`, `.ikai/graph.json`, `.ikai/sources/`, and `nodes/`.
- **FR-002**: The system MUST provide `ikai init .` to initialize the current working directory as a namespace, prompting the user for a namespace name and creating `.ikai/` and `nodes/` in-place.
- **FR-003**: The `ikai init` command MUST auto-detect the authenticated username from `ikai auth` and prefix the namespace as `@<username>/<name>`. If no auth exists, a local-only placeholder MUST be used.
- **FR-004**: The `.ikai/config.yaml` MUST store: namespace name, remote name (if configured), created timestamp, and source-of-truth mode (local or remote).
- **FR-005**: The system MUST refuse to init inside a directory that already contains `.ikai/config.yaml`.

#### Node File Format

- **FR-006**: Each knowledge node MUST be represented as a single `.md` file in the `nodes/` directory at the namespace root.
- **FR-007**: Each node `.md` file MUST contain YAML frontmatter with: `id` (UUID), `type` (concept/entity/claim/source/question/synthesis/section), `namespace`, `authority`, `sources` (array of source paths), `edges` (array of `{to|from, type, weight}` objects), `last_confirmed_at`, `created_at`, `updated_at`.
- **FR-008**: The content below the YAML frontmatter MUST be the node's body text in markdown — this is the user-editable portion.
- **FR-009**: Node `.md` filenames MUST be derived from the node title as a URL-safe slug (lowercase, hyphens for spaces, max 80 characters), with collision resolution by appending a numeric suffix.
- **FR-010**: The system MUST maintain `.ikai/graph.json` as a derived index of all nodes and edges, rebuilt from `.md` files when inconsistencies are detected.

#### Source Storage

- **FR-011**: The system MUST copy raw source documents to `.ikai/sources/` during ingest, preserving the original filename.
- **FR-012**: For HTTP/HTTPS source URLs, the system MUST download the content, convert it to markdown, and store the result in `.ikai/sources/`.
- **FR-013**: The remote store (Supabase) MUST store only source metadata: original URL or file path, content hash, title, and ingested timestamp. Full source content MUST NOT be stored in the remote database.

#### Git-Like Operations

- **FR-014**: The system MUST provide `ikai status` to show: modified nodes (body or frontmatter changed vs `graph.json`), new nodes (`.md` files not in `graph.json`), deleted nodes (in `graph.json` but `.md` file missing), and unchanged nodes — relative to the current `graph.json` state.
- **FR-015**: The system MUST provide `ikai diff [node-slug]` to show the specific changes between a node's `.md` file and its `graph.json` entry, including body text changes and frontmatter changes.
- **FR-016**: The system MUST provide `ikai push` to upload all local changes (new, modified, deleted nodes and edges) to the configured remote store, validating write access before sending any data.
- **FR-017**: The system MUST provide `ikai pull` to download changes from the configured remote, updating local `.md` files and `graph.json`. Non-conflicting changes MUST be applied automatically. Conflicting changes MUST halt the pull with a list of conflicts.
- **FR-018**: The system MUST provide `ikai clone @user/namespace` to create a new local directory from a remote namespace, downloading all nodes as `.md` files and building the local `.ikai/` structure.
- **FR-019**: When `ikai push` is attempted on a namespace with read-only access, the system MUST reject the push and suggest `ikai propose` as the alternative.

#### Remote Management

- **FR-020**: The system MUST provide `ikai remote add <name> <supabase-url> <anon-key>` to save a named remote connection to the global config at `~/.ikai-data/remotes.json`.
- **FR-021**: The system MUST provide `ikai remote list` to show all saved remotes with name, URL, and default status.
- **FR-022**: The system MUST provide `ikai remote remove <name>` to delete a saved remote.
- **FR-023**: The system MUST provide `ikai remote set-default <name>` to set the default remote used when no `--remote` flag is specified.
- **FR-024**: `ikai init` MUST prompt the user to select a remote from existing saved remotes (or skip for local-only mode) and store the selection in `.ikai/config.yaml`.

#### Namespace Management

- **FR-025**: The system MUST provide `ikai namespaces` to list all known namespaces with columns: namespace name, local directory path (or "not cloned"), remote name, and access level (owner/write/read).
- **FR-026**: The `ikai namespaces` command MUST aggregate both local namespaces (discovered by scanning `~/.ikai-data/namespace-registry.json`) and remote namespaces (queried from the default remote if configured).
- **FR-027**: The system MUST maintain a global namespace registry at `~/.ikai-data/namespace-registry.json` mapping namespace names to local directory paths, updated on `ikai init`, `ikai clone`, and `ikai pull`.

#### Authentication and Access Control

- **FR-028**: The `ikai auth login` command MUST remain the sole authentication mechanism, using GitHub or Google OAuth via Supabase.
- **FR-029**: The authenticated username MUST be auto-detected from the auth token and used as the namespace owner prefix (`@<username>/`), with no manual username entry.
- **FR-030**: All existing access control mechanisms (grant, revoke, authority checking, proposal workflow) MUST continue to function identically. No IAM changes are required.
- **FR-031**: `ikai init` MUST work without authentication for local-only use. Authentication MUST only be required for push, pull, clone, and remote query operations.

#### Maintenance and Sync

- **FR-032**: `ikai lint --sync` MUST read all `.md` files in `nodes/`, compare them against `graph.json`, and update `graph.json` to reflect any changes made directly to `.md` files (body edits, frontmatter edge additions/removals, title changes).
- **FR-033**: When a node title is changed in frontmatter, `ikai lint --sync` MUST rename the `.md` file to match the new title slug.

#### MCP Server Removal

- **FR-034**: The `packages/mcp-server/` directory and all its contents MUST be deleted.
- **FR-035**: All references to the MCP server MUST be removed from: `pnpm-workspace.yaml`, `README.md`, test files (`mcp-schema-validation.test.ts`, `mcp-tools.test.ts`, `setup-verification.test.ts`), and `copilot-instructions.md`.
- **FR-036**: The `@modelcontextprotocol/sdk` dependency MUST be removed from the monorepo.

### Key Entities

- **Namespace Directory**: A filesystem directory mapped 1:1 to an ikai namespace. Contains `.ikai/` (hidden config/data), `nodes/` (user-facing node files). Identified by the `@<owner>/<name>` namespace string in `.ikai/config.yaml`.
- **Node File**: A markdown file in `nodes/` representing a single knowledge node. YAML frontmatter carries metadata and edges; body below frontmatter is user-editable content. Filename is a slug of the node title.
- **Graph Index** (`graph.json`): A derived JSON file in `.ikai/` containing all node metadata and edge definitions. Used for fast traversals and diffing without parsing every `.md` file. Rebuilt from `.md` files as needed.
- **Remote**: A named connection to a Supabase instance, stored globally in `~/.ikai-data/remotes.json`. Carries name, URL, and anon key. One remote can be set as default.
- **Namespace Registry**: A global JSON file at `~/.ikai-data/namespace-registry.json` mapping namespace names to local filesystem paths. Updated on init/clone/pull.
- **Raw Source**: An immutable copy of an ingested document, stored at `.ikai/sources/<filename>.md`. Only metadata (path, hash, title) is synced to the remote.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A new user can go from `npm i -g ikai` to a working local namespace with an ingested document in under 2 minutes, with no external service setup required.
- **SC-002**: All node files are readable and editable as standard markdown in any text editor or IDE, with no proprietary format or tooling required to view them.
- **SC-003**: `ikai status` accurately reports 100% of local changes (new, modified, deleted nodes) when compared against the graph index.
- **SC-004**: `ikai push` and `ikai pull` transfer only changed nodes, completing a sync of 10 changed nodes in a 500-node namespace in under 10 seconds on a standard broadband connection.
- **SC-005**: Cross-namespace remote queries return results within 3 seconds without requiring the namespace to be cloned locally.
- **SC-006**: After removing the MCP server, the full test suite passes with zero regressions and the total dependency count of the CLI package decreases.
- **SC-007**: Users can edit node frontmatter to add/remove relationships, and `ikai lint --sync` correctly reflects 100% of manual edge changes in the graph index.

## Assumptions

- Users are comfortable with markdown files and YAML frontmatter (target audience: developers and technical knowledge workers).
- The existing Supabase OAuth flow, RLS policies, and grant/revoke system are correct and remain unchanged. This feature restructures the local representation and sync mechanics — not the access control model.
- DuckDB remains the local query engine for graph traversals and analysis. The `.md` files and `graph.json` are the portable representations; DuckDB loads `graph.json` for in-memory querying.
- Conflict resolution in `ikai pull` follows a simple model for v1: halt on conflict, user resolves manually. Automatic three-way merge is out of scope.
- The existing ingest pipeline (extraction JSON format, dedup logic, diff computation) remains functionally identical — only the output target changes from cloud-first to local-first.
- The VS Code extension continues to work by calling CLI commands; it reads `nodes/` and `.ikai/graph.json` from the workspace directory for visualization.
- Skills (`.github/skills/`) are updated to reference the new CLI commands (`ikai init`, `ikai status`, `ikai push`, `ikai pull`, `ikai remote`) but their fundamental structure (markdown files instructing agents to call CLI) does not change.
