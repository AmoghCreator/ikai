<!--
  Sync Impact Report
  ==================
  Version change: 2.0.0 → 3.0.0 (MAJOR — CLI is backbone, scripts are automation helpers not ground truth)
  Modified principles:
    - II. CLI Is the Only Write Path → CLI Is the Application (owns all data logic)
    - V. Deterministic Script Layer → Scripts Are Automation Helpers (CLI is ground truth, not scripts)
  Architecture Constraints updated:
    - CLI role changed from "routing layer" to "core application logic"
    - Scripts role changed from "ground truth of behavior" to "multi-step automation helpers"
  Removed sections: N/A
  Templates requiring updates:
    - .specify/templates/plan-template.md ✅ no updates needed
    - .specify/templates/spec-template.md ✅ no updates needed
    - .specify/templates/tasks-template.md ✅ no updates needed
  Follow-up TODOs: none
-->

# IKAI Constitution

## Core Principles

### I. Graph Is Source of Truth

The typed node/edge graph in the centralized cloud data store is
the single canonical representation of all knowledge. Local
projections at `~/.ikai-data/` are cached subsets of mounted
namespaces — never the source of truth. Markdown files under
`wiki/` are rendered projections — never edited directly, never
treated as authoritative. Every query, every traversal, and
every mutation operates against the cloud store (with local
cache for read performance).

- Wiki pages MUST be regenerated from graph state via
  `ikai render`, never hand-edited.
- `index.md` and `log.md` are derived artifacts maintained by
  the CLI render module, not by humans or agents.
- If the cloud store and a local projection disagree, the
  cloud store wins.
- If the graph and a wiki page disagree, the graph wins.

**Rationale**: A single source of truth eliminates drift between
representations and makes every graph algorithm operate on
consistent data.

### II. CLI Is the Application

The `ikai` CLI is the backbone of IKAI. It owns all data logic:
graph CRUD, traversal algorithms, ingest processing, namespace
authority enforcement, lint analysis, federation sync, wiki
rendering, and auth. All behavioral ground truth lives in the CLI.

- Every mutation AND every read operation is implemented
  directly in the CLI. The CLI is not a routing layer —
  it is the application.
- Agents MUST invoke named CLI commands (e.g., `ikai add node`,
  `ikai ingest`, `ikai traverse`). The MCP Skill translates
  tool calls into CLI invocations. The VS Code extension
  reads CLI output for visualization. Neither adds logic.
- No agent, no script, and no human directly modifies the
  graph store or bypasses the CLI.
- Read operations (traversal, explain, hubs) and write
  operations (add, update, remove, ingest) both go through
  the CLI. There is no read-only exception to this rule.
- The CLI supports `--json` output for machine consumption
  by MCP clients, scripts, and the VS Code extension.

**Rationale**: Centralizing all logic in the CLI means there
is exactly one place to look for behavioral ground truth.
Scripts, agents, and views are consumers — they do not
duplicate or override CLI logic.

### III. Agent-Agnostic via MCP

IKAI MUST work with any LLM agent that speaks the Model Context
Protocol — GitHub Copilot Chat, Claude Code, Cursor, OpenCode,
or any future agent. No per-agent customization is permitted in
the core system.

- The MCP Skill MUST expose graph operations as JSON-RPC tools
  with self-describing schemas.
- Agent-specific configuration (keybindings, prompt preambles)
  lives outside IKAI's codebase.
- All CLI output MUST be parseable (JSON flag) so any MCP client
  can consume it without agent-specific formatting.

**Rationale**: The knowledge graph outlives any single agent
product. Coupling to one agent creates vendor lock-in and
fragile integrations.

### IV. Namespace Authority

Every node and edge belongs to exactly one namespace
(e.g., `@amogh/frontend`). The namespace is the authority
boundary that governs all write permissions.

- Writes to a namespace you own execute immediately.
- Writes to a collaborator namespace (explicitly granted)
  execute and are tagged with the writer's identity.
- Writes to a read-only or unowned namespace MUST be
  intercepted by the CLI and converted into proposal nodes
  with a `proposes_change_to` edge.
- Namespace ownership is stored in the cloud store's
  `namespace_grants` table and enforced by both the CLI
  authority enforcer and Supabase RLS policies on every
  write command.

**Rationale**: Without authority boundaries, concurrent agents
and federated collaborators would create irreconcilable
conflicts. Proposals make cross-namespace contribution safe.

### V. Scripts Are Automation Helpers

Bash/PowerShell scripts in `scripts/` are multi-step automation
helpers that chain CLI commands together for workflows the
agent needs to run repeatedly. They are convenience wrappers,
not the execution engine.

- Scripts MUST only invoke CLI commands — they MUST NOT
  access the graph store, cloud API, or local DuckDB directly.
- Every operation a script performs MUST also be achievable
  step-by-step via individual CLI commands. Scripts add
  convenience, not capability.
- Scripts contain no graph math, no file I/O against the
  store, and no authority logic — all of that lives in
  the CLI.
- The MCP Skill MAY invoke scripts for routine multi-step
  workflows (e.g., full ingest pipeline), but this is
  equivalent to the agent calling the CLI steps in sequence.
- Scripts are provided in both Bash (Linux/macOS) and
  PowerShell (Windows) variants.

**Rationale**: Keeping scripts as thin CLI orchestrators
ensures there is a single source of behavioral truth (the CLI).
Duplicating logic in scripts creates drift, testing burden,
and silent behavioral inconsistencies.

### VI. Federated by Design

Knowledge graphs MUST be publishable, subscribable, and
mergeable across namespace boundaries. Federation is not an
add-on — the data model, authority system, and merge logic
are designed for it from the start.

- `ikai publish` exports a namespace to a registry.
- `ikai subscribe` pulls a remote namespace locally.
- `ikai sync` merges federated updates using authority-aware
  conflict resolution.
- Conflicting changes from federated sources become proposals,
  never silent overwrites.
- Graph diff between namespace versions is the core merge
  primitive.

**Rationale**: Knowledge that cannot be shared and composed
across boundaries stays siloed. Federation turns IKAI from a
personal tool into a platform.

### VII. Lives Outside Codebases

All IKAI data resides in the centralized cloud store, with
scoped projections cached locally at `~/.ikai-data/`. No graph
data, wiki pages, or raw sources live inside any project
repository.

- A `.ikai-context.yaml` file in a codebase is a mounting
  instruction only — it declares which namespaces to load,
  but stores zero data.
- The local projection at `~/.ikai-data/` contains only the
  namespaces currently mounted — it is a cache, not the
  canonical store.
- Multiple projects MAY mount overlapping namespaces; they
  share the same underlying cloud graph.

**Rationale**: Knowledge transcends any single project.
Embedding it in a repo couples its lifecycle to that repo's
and prevents cross-project reuse. Cloud-primary storage
ensures knowledge survives machine loss and enables federation.

### VIII. Cloud-Primary, Local-Projected

The centralized cloud data store is the source of truth for
all knowledge. `~/.ikai-data/` is a local projection cache
containing only mounted namespaces.

- All writes MUST be committed to the cloud store. The CLI
  syncs writes to the cloud before confirming success.
- Local projections are pulled from the cloud when namespaces
  are mounted or sync is invoked.
- When the cloud store is unreachable, the system operates in
  read-only mode against the local projection. All writes are
  blocked until connectivity returns.
- No offline write queue — this eliminates merge conflicts
  from unsynchronized local mutations.

**Rationale**: Cloud-primary storage ensures knowledge can grow
beyond local disk capacity, survives machine loss, enables
federation natively, and keeps all clients consistent without
complex conflict reconciliation.

### IX. OAuth Identity

User identity is established via OAuth providers (GitHub,
Google, or similar). The authenticated username determines the
namespace root (e.g., GitHub user `alice` → `@alice/*`).

- The cloud store MUST verify namespace ownership server-side.
  Client-side claims of identity are never trusted.
- Collaborator grants (write access to another user's
  namespace) are stored in the cloud registry and verified
  on every write.
- No custom account system is built. Identity piggybacks on
  established OAuth providers.

**Rationale**: OAuth provides globally unique, verifiable
identities without building auth infrastructure. It aligns
with the developer tooling ecosystem where IKAI lives.

### X. Visual Graph Explorer

IKAI MUST provide a VS Code webview panel that renders an
interactive graph visualization. The graph panel is a companion
to chat — it enables spatial exploration and node selection for
chat context.

- Users MUST be able to pan, zoom, click-to-inspect, and
  filter the graph by namespace, node type, or search term.
- Users MUST be able to select nodes and attach them as
  context to Copilot Chat conversations (drag-to-chat or
  explicit attach action).
- The graph visualization MUST update in response to graph
  mutations without manual refresh.
- The webview communicates with the IKAI backend via the same
  CLI/MCP layer — it does not bypass the architecture.

**Rationale**: A knowledge graph without a visual interface is
invisible infrastructure. Visual exploration builds user trust,
surfaces unexpected connections, and makes the graph tangible.

## Architecture Constraints

IKAI follows a strict four-layer architecture. Each layer has
a single responsibility and communicates only with adjacent
layers.

| Layer | Component | Responsibility |
|-------|-----------|----------------|
| 4.5 | VS Code Webview Panel | Visual graph exploration, node selection, drag-to-chat-context. View only — no logic. |
| 4 | LLM Agent Chat | User interaction, reasoning, deciding which CLI ops to invoke |
| 3 | IKAI MCP Skill | Thin adapter: translate JSON-RPC tool calls into CLI invocations. No logic. |
| 2 | IKAI CLI (`ikai`) | **The application.** Owns all data logic: graph CRUD, traversal, ingest, lint, sync, auth, federation. |
| 1.5 | Scripts (`scripts/`) | Multi-step automation helpers that chain CLI commands. No direct store access. |
| 1 | Cloud API + Auth | Supabase: canonical graph store, RLS namespace enforcement, OAuth identity |
| 0.5 | Local Projection (`~/.ikai-data/`) | DuckDB cache of mounted namespaces for fast reads |
| 0 | Cloud Data Store | Canonical graph database, raw sources, registry, operation log |

- Layer 4 and 4.5 MUST invoke CLI operations via Layer 3
  (MCP) or directly. Neither Layer 3, 4, nor 4.5 contains
  graph logic — they are consumers of the CLI.
- Layer 2 (CLI) is the only place where graph logic lives.
  It MUST NOT delegate core operations to scripts; scripts
  call the CLI, not the reverse.
- Layer 1.5 scripts MUST only call Layer 2 CLI commands.
  They MUST NOT access Layers 0–1 directly.
- Layer 0.5 (local projection) is a read cache. All writes
  go to Layer 0 (cloud store) via the CLI, then propagate
  to the local cache.
- Storage technology for the cloud store is Supabase
  (PostgreSQL + RLS + Auth). Local projection uses DuckDB.
- Typed node types: `concept`, `entity`, `claim`, `source`,
  `question`, `synthesis`.
- Typed edge types: `contradicts`, `supports`, `defines`,
  `extends`, `derived_from`, `mentions`, `proposes_change_to`.

## Development Workflow

### The Operating Loop

Every agent session follows the same four-phase loop, adapted
from SpecKit's execution discipline:

1. **Ingest** — Process raw sources into graph nodes and edges.
   Runs graph diff, updates nodes, renders wiki, refreshes
   index, appends to log.
2. **Query** — Traverse the graph to assemble LLM context.
   BFS, DFS, k-hop, shortest-path, hubs, community detection.
   Answers MAY be filed back as new nodes.
3. **Lint** — Health-check the graph. Detect orphans,
   contradictions, stale claims, missing backlinks, cycles.
   Output feeds the next ingest queue.
4. **Sync** — Pull federated namespace updates. Authority-aware
   merge with proposal generation for conflicts.

### Build Order

Each step MUST be independently shippable. Later steps depend
on earlier ones but MUST NOT block earlier steps from shipping.

1. Core graph engine (cloud store + local projection CRUD + namespace schema)
2. Traversal + tree commands (BFS, DFS, parents, children, hubs)
3. VS Code extension with graph webview panel
4. Script layer (ingest, render, lint scripts)
5. MCP Skill (JSON-RPC tool exposure)
6. Lint engine (orphans, contradictions, stale claims, cycles)
7. Advanced graph ops (community detection, centrality, link
   prediction)
8. Federation (publish, subscribe, merge, propose)
9. Public registry (discovery layer)

### Quality Gates

- Every CLI command MUST support `--json` output for machine
  consumption alongside human-readable default output.
- Every script MUST be testable in isolation with fixture data.
- Graph integrity constraints (no dangling edge references,
  no duplicate node IDs) MUST be enforced at the CLI layer.
- The lint engine MUST run cleanly (zero critical warnings)
  before any namespace is published.

## Governance

This constitution is the supreme governing document for IKAI.
All design decisions, code reviews, and feature implementations
MUST comply with these principles. Conflicts between this
document and any other artifact are resolved in favor of this
constitution.

### Amendment Procedure

1. Propose the change with a rationale and impact assessment.
2. Update this document with the amendment.
3. Increment the version according to semantic versioning:
   - **MAJOR**: Principle removal, redefinition, or backward-
     incompatible governance change.
   - **MINOR**: New principle or section added, or materially
     expanded guidance.
   - **PATCH**: Clarifications, wording, typo fixes,
     non-semantic refinements.
4. Update `LAST_AMENDED_DATE` to the amendment date.
5. Propagate changes to dependent templates if affected.

### Compliance Review

- Every spec MUST include a Constitution Check that verifies
  alignment with these principles before implementation begins.
- Complexity beyond what is described here MUST be justified in
  writing with a rationale for why a simpler approach is
  insufficient.

**Version**: 3.0.0 | **Ratified**: 2026-04-09 | **Last Amended**: 2026-04-09
