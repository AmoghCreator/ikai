# Feature Specification: Federated Knowledge Graph for AI Agents (IKAI)

**Feature Branch**: `001-federated-knowledge-graph`  
**Created**: 2026-04-09  
**Status**: Draft  
**Input**: User description: "A federated, agent-agnostic knowledge graph where every node is an indivisible unit of truth. Inspired by Karpathy's LLM Wiki concept — instead of re-deriving knowledge on every query, the system incrementally builds and maintains a persistent, structured, interlinked knowledge graph that compounds with every source ingested. Solves three problems left open by the wiki approach: no computable structure, no authority model, and codebase-bound storage."

## Clarifications

### Session 2026-04-09

- Q: What is the primary visual interface for browsing and interacting with the knowledge graph? → A: VS Code webview panel with interactive graph visualization and drag-to-chat-context
- Q: How should the system identify duplicate or near-duplicate nodes during ingestion? → A: Hybrid — deterministic title pre-filter narrows candidates within the namespace, then the LLM agent (already in the loop during ingest) decides merge-vs-create based on content similarity
- Q: What is the storage architecture — cloud-primary or local-primary? → A: Cloud-primary store with local scoped projections. The full graph lives in a centralized cloud data store. `~/.ikai-data/` is a local cache of mounted namespaces only, not the canonical store. Writes sync back to the cloud.
- Q: How does the cloud store handle user identity and authentication? → A: OAuth via existing providers (GitHub/Google). Username becomes namespace root (e.g., `@github-user`). Namespace ownership is verified by the cloud store.
- Q: What is the offline behavior when the cloud store is unreachable? → A: Read-only against local projection. Writes are blocked until connectivity returns. No offline write queue or conflict reconciliation needed.
- Q: How should a resolved proposal edge be handled when `ikai propose accept/reject` is called? → A: Delete the `proposes_change_to` edge on resolution — the proposal node's `status` field (ACCEPTED/REJECTED/SUPERSEDED) preserves the full history; no new edge type is needed; FR-004 enum is unchanged.
- Q: When the LLM decides to merge a new node into an existing one during ingest, what does the CLI update? → A: The extraction file MUST include the full merged body (agent is responsible for producing it); CLI replaces the existing node body with the extraction body, merges the sources arrays (union, no duplicates), and sets confidence to max(existing_confidence, new_confidence).
- Q: How does `ikai context <id>` bound its output size for different LLM context windows? → A: Fixed max-nodes with a `--max-nodes <n>` flag (default 20); the agent passes its own context budget via this flag; the CLI returns the highest-scoring hub-weighted nodes up to that limit.
- Q: What timestamp resets the confidence decay clock — `updated_at` (any field change) or only new supporting evidence? → A: A dedicated `last_confirmed_at` field on Node (added to FR-001); it is reset only when an incoming `supports` or `derived_from` edge pointing TO this node is created, not on cosmetic edits.
- Q: Does IKAI support team/org-owned namespaces (e.g. `@myorg/topic`) in v1? → A: No — v1 uses grants only; one person owns a namespace and may grant write access to collaborators; org-level or team-owned namespaces are out of scope for v1.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ingest a Source and Build Knowledge (Priority: P1)

A user has just read a paper, article, or document and wants to capture its key concepts, claims, and relationships permanently. They open their AI agent chat (Copilot, Claude Code, Cursor, etc.), paste or reference the source, and ask the agent to process it. The agent reads the source, identifies entities and relationships, and invokes the ingest operation. The system extracts structured knowledge, updates the graph with new and modified nodes/edges, renders updated wiki pages, and logs the operation — all without the user ever running a CLI command or understanding the underlying graph structure.

**Why this priority**: This is the fundamental value proposition — knowledge that compounds. Without ingestion, there is no graph. Every other capability depends on having nodes and edges to work with.

**Independent Test**: Can be fully tested by providing a markdown document to the agent and verifying that nodes and edges are created in the graph store, wiki pages are rendered, and the index is updated.

**Acceptance Scenarios**:

1. **Given** an empty graph and a raw markdown source, **When** the user asks the agent to process the source, **Then** the system creates nodes for each key concept, entity, and claim found in the source, creates typed edges between related nodes, stores the raw source immutably, renders wiki pages for each new node, updates the index, and appends an entry to the operation log.
2. **Given** a graph that already contains nodes for "module federation," **When** the user ingests a new paper that also discusses module federation, **Then** the ingest script surfaces candidate matches via title pre-filter, the LLM agent decides to merge based on content similarity, and the system updates existing nodes with enriched content rather than creating duplicates, adds new relationships, and updates wiki pages.
3. **Given** a source with claims that contradict existing nodes, **When** the source is ingested, **Then** the system creates a `contradicts` edge between the conflicting nodes and flags the contradiction for the user's attention.

---

### User Story 2 - Query and Navigate the Knowledge Graph (Priority: P1)

A user wants to explore what they know about a topic, understand how two concepts are related, or assemble context for a task. They ask the agent a question in natural language. The agent reads the graph index for orientation, then uses traversal operations (BFS expansion, shortest path, parent/child tracing, hub identification) to assemble the right set of nodes as context. The agent synthesizes an answer grounded in the graph's structured knowledge, and the exploration itself can be saved back as new nodes — so even querying compounds the knowledge base.

**Why this priority**: Equally critical to ingestion — a knowledge graph with no way to query or navigate is useless. This is the primary way users derive value from their accumulated knowledge on a daily basis.

**Independent Test**: Can be fully tested by populating a graph with sample nodes and edges, then issuing traversal commands and verifying correct node sets are returned for BFS, DFS, shortest-path, parent/child, and hub queries.

**Acceptance Scenarios**:

1. **Given** a graph with nodes spanning multiple topics, **When** the user asks "how is concept X connected to concept Y?", **Then** the agent invokes a shortest-path traversal and presents the chain of nodes and edge types linking the two concepts.
2. **Given** a concept node, **When** the user asks "what do I need to understand before this makes sense?", **Then** the agent traces parent/provenance edges and returns the prerequisite chain in topological order.
3. **Given** a namespace with many nodes, **When** the user asks for an overview, **Then** the agent invokes hub identification and returns the most central/important nodes as entry points for orientation.

---

### User Story 3 - Maintain Graph Health via Lint (Priority: P2)

A user wants to keep their knowledge base healthy and identify gaps. They ask the agent to run a health check. The system analyzes the entire graph and produces a structured report: orphan nodes with no connections, contradictions between claims, stale claims whose confidence has decayed over time, missing backlinks, circular reasoning chains, and suggested new questions to investigate. The user reviews the report and decides what to address next, turning lint output into the next ingestion queue.

**Why this priority**: Without maintenance, knowledge graphs degrade over time. This keeps the system honest and surfaces the most valuable next actions. Slightly lower priority than core ingest/query because it enhances an existing graph rather than creating the initial capability.

**Independent Test**: Can be fully tested by constructing a graph with known issues (orphan nodes, contradiction edges, stale nodes, cycles) and verifying the lint report correctly identifies each issue.

**Acceptance Scenarios**:

1. **Given** a graph with orphan nodes (no incoming or outgoing edges), **When** lint is run, **Then** the report lists each orphan node with a suggestion to either connect it or remove it.
2. **Given** claims older than 90 days with no new supporting sources, **When** lint is run, **Then** the report flags these as stale with decayed confidence scores and suggests re-verification.
3. **Given** a circular derivation chain (A derives-from B derives-from C derives-from A), **When** lint is run, **Then** the report flags this as a critical warning for unsound circular reasoning.

---

### User Story 4 - Namespace Authority and Cross-Namespace Proposals (Priority: P2)

A user works with knowledge organized into namespaces (e.g., `@alice/frontend`, `@core/distributed-systems`). When they write to their own namespace, mutations execute immediately. When they reference or want to modify a read-only federated namespace, the system automatically intercepts the write and creates a proposal node in the user's own namespace with a `proposes_change_to` edge — without breaking the agent's workflow or requiring the user to understand permission logic.

**Why this priority**: Authority control is essential for multi-user and federated scenarios. Without it, any agent can overwrite any knowledge, making the system unreliable for serious use. Needed before federation but independently valuable for personal namespace organization.

**Independent Test**: Can be fully tested by configuring two namespaces (one owned, one read-only), attempting writes to each, and verifying that owned-namespace writes execute while read-only writes become proposals.

**Acceptance Scenarios**:

1. **Given** a user with authority over `@alice/frontend`, **When** the agent creates a node in that namespace, **Then** the node is created immediately and a log entry is appended.
2. **Given** a read-only subscription to `@core/distributed-systems`, **When** the agent attempts to add an edge to a node in that namespace, **Then** the system creates a proposal node in the user's own namespace with a `proposes_change_to` edge linking to the target node, and the agent receives a "proposal created" response.
3. **Given** a collaborator namespace where the user has been granted write access, **When** the agent creates a node, **Then** the node is created and tagged with the user's identity as the author.

---

### User Story 5 - Federated Sync and Merge (Priority: P3)

A user subscribes to knowledge graphs published by others (e.g., a team's shared system design graph, or community-curated reference material). They ask the agent to sync, and the system pulls updates from all subscribed namespaces, runs authority-aware conflict resolution, applies non-conflicting updates directly, and surfaces conflicting changes as proposals for the user to review. The agent helps the user decide which proposals to accept, reject, or modify.

**Why this priority**: Federation is the long-term platform vision that transforms IKAI from a personal tool into a collaborative knowledge network. It depends on all prior capabilities being solid.

**Independent Test**: Can be fully tested by setting up two separate graph stores with overlapping content, publishing one, subscribing from the other, making changes, syncing, and verifying that non-conflicting changes merge cleanly while conflicts become proposals.

**Acceptance Scenarios**:

1. **Given** a subscription to `@bob/research` and new nodes added by Bob since last sync, **When** the user runs sync, **Then** new non-conflicting nodes and edges appear in the local view of that namespace.
2. **Given** Bob updated a node that the user also modified locally via a proposal, **When** sync runs, **Then** the conflicting change becomes a proposal node in the user's namespace with details of both versions, and the agent surfaces it for review.
3. **Given** the user accepts a proposal from a synced namespace, **When** the proposal is accepted, **Then** the proposal node is resolved, the `proposes_change_to` edge is archived, and the accepted content is integrated.

---

### User Story 6 - Project-Scoped Context Mounting (Priority: P2)

A user opens a codebase that contains a `.ikai-context.yaml` file. The agent automatically detects this file and loads the specified namespaces from the global store, giving the agent access to all relevant knowledge for that project without any manual configuration. The knowledge itself never lives inside the codebase — only the mounting instruction does.

**Why this priority**: This bridges the gap between the global knowledge store and per-project workflows. It makes IKAI practical for daily development by automatically providing relevant context when the user opens a project.

**Independent Test**: Can be fully tested by creating a `.ikai-context.yaml` in a project directory, populating the global store with matching namespaces, and verifying the agent loads the correct namespaces on session start.

**Acceptance Scenarios**:

1. **Given** a project with a `.ikai-context.yaml` mounting `@alice/frontend-arch` and `@core/distributed-systems`, **When** the agent starts a session in that project, **Then** both namespaces are pulled from the cloud store into the local projection at `~/.ikai-data/` and become available for querying.
2. **Given** `@core/*` is listed under `readonly_namespaces`, **When** the agent attempts to write to `@core/distributed-systems`, **Then** the write is intercepted and converted to a proposal as per namespace authority rules.
3. **Given** no `.ikai-context.yaml` in the project, **When** the agent starts, **Then** only the user's default personal namespace is loaded.

---

### User Story 7 - Visual Graph Explorer in VS Code (Priority: P2)

A user wants to see their knowledge graph visually — not just as text responses in chat. They open a VS Code webview panel (sidebar or editor tab) that renders an interactive graph visualization of nodes and edges. They can pan, zoom, click nodes to inspect details, filter by namespace or node type, and — critically — select one or more nodes and drag them into Copilot Chat as attached context. This turns the graph into a browsable, spatial interface where the user can visually discover connections and then seamlessly bring that knowledge into a conversation.

**Why this priority**: A knowledge graph without a visual interface is invisible infrastructure. Users need spatial orientation to understand structure, discover unexpected connections, and build trust in their accumulated knowledge. Drag-to-chat-context bridges the visual explorer and the agent interaction model.

**Independent Test**: Can be fully tested by populating a graph, opening the webview panel, verifying nodes and edges render correctly, and confirming that selecting nodes and dragging them into Copilot Chat attaches the node content as context.

**Acceptance Scenarios**:

1. **Given** a populated knowledge graph, **When** the user opens the IKAI graph panel in VS Code, **Then** the panel renders an interactive force-directed (or similar) graph visualization showing nodes as labeled circles and edges as typed connections, with pan and zoom controls.
2. **Given** the graph panel is open, **When** the user clicks a node, **Then** a detail view shows the node's title, type, namespace, body content, confidence score, and connected edges.
3. **Given** the graph panel is open, **When** the user selects one or more nodes and drags them into Copilot Chat (or uses a context-attach action), **Then** the node content is attached as context to the chat conversation, and the agent can reference that knowledge in its response.
4. **Given** a large graph, **When** the user applies filters (by namespace, node type, or search term), **Then** the visualization updates to show only matching nodes and their immediate connections.

---

### Edge Cases

- What happens when two ingested sources define the same concept with subtly different meanings? The system should create both nodes and add a `contradicts` or `extends` edge, flagging the ambiguity for user resolution.
- How does the system handle ingestion of a source that is identical to one already processed? It should detect the duplicate raw source and skip re-ingestion, reporting that the source was already processed.
- What happens when a traversal query returns more nodes than can fit in the agent's context window? The system should respect the depth/hop limits and allow the agent to request further expansion incrementally.
- How does the system handle a corrupted or inaccessible graph store? It should report a clear error and refuse to perform write operations rather than silently corrupting data. If the cloud store is unreachable, the system operates in read-only mode against the local projection — queries work, but ingestion, mutations, and sync are blocked until connectivity returns.
- What happens when a user unsubscribes from a federated namespace that has nodes with local edges pointing to it? The system should preserve the edges as "dangling references" with a warning, not silently delete them.
- How does the system handle concurrent writes from multiple agent sessions to the same namespace? It should use the operation log to detect conflicts and apply last-write-wins with the conflict surfaced in the next lint run.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST store knowledge as typed nodes with a defined schema (id, namespace, type, title, body, sources, confidence, authority, last_confirmed_at, timestamps). The `last_confirmed_at` field records when the most recent incoming `supports` or `derived_from` edge was created for this node — it is the basis for confidence decay calculation and is updated by the CLI whenever such an edge is added, not on general node mutations.
- **FR-002**: System MUST store relationships as typed edges with a defined schema (id, from, to, type, weight, authored_by, namespace, timestamps).
- **FR-003**: System MUST support the following node types: `concept`, `entity`, `claim`, `source`, `question`, `synthesis`.
- **FR-004**: System MUST support the following edge types: `contradicts`, `supports`, `defines`, `extends`, `derived_from`, `mentions`, `proposes_change_to`.
- **FR-005**: System MUST enforce namespace authority on every write operation — owned namespaces execute immediately, read-only namespaces produce proposals.
- **FR-006**: System MUST provide an ingest operation that accepts a raw source path and a structured extraction file (`--extracted <path>` or `-` for stdin) containing LLM-extracted entities and relationships. The extraction file follows the Ingest Extraction Schema (see `contracts/cli-contract.md`): an array of proposed nodes with titles, types, bodies, and sources, plus an array of proposed edges with from/to/type. The CLI takes responsibility for: running a graph diff against existing nodes, executing deduplication (title pre-filter then LLM merge decision), performing CRUD operations, rendering wiki pages, updating the index, and appending to the operation log. The LLM agent is responsible for reading the source and producing the extraction file — the CLI does not embed an LLM. **Merge behavior**: when the LLM decides to merge a proposed node into an existing one, the extraction file MUST supply the full merged body (the agent reads the existing node via `ikai explain` and produces the combined content). The CLI then: replaces the existing node body with the extraction body, merges the `sources` arrays as a set union (no duplicates), and sets `confidence` to `max(existing_confidence, extracted_confidence)`.
- **FR-007**: System MUST store raw source documents immutably — they are never modified after ingestion.
- **FR-008**: System MUST render human-readable wiki pages from graph nodes, organized by namespace.
- **FR-009**: System MUST maintain a content-oriented index that serves as the agent's entry point for orientation on every query.
- **FR-010**: System MUST maintain an append-only operation log recording every mutation.
- **FR-011**: System MUST support graph traversal operations: BFS, DFS, k-hop expansion, shortest path, parent tracing, child tracing, and bounded tree expansion. The `ikai context <id>` command assembles an optimal node set for LLM prompt assembly and MUST accept a `--max-nodes <n>` flag (default: 20) so agents can tune output to their context window budget; the CLI returns the highest-scoring hub-weighted nodes up to that limit.
- **FR-012**: System MUST support importance analysis operations: hub identification (PageRank/degree centrality) and bridge detection (betweenness centrality).
- **FR-013**: System MUST support structural analysis operations: community detection, strongly connected components, articulation points, and cycle detection.
- **FR-014**: System MUST provide a lint operation that detects orphan nodes, contradictions, stale claims (via confidence decay), missing backlinks, circular reasoning, and suggested new questions. Suggested new questions are generated by a structural heuristic: any node with in-degree ≥ 3 (many things reference it) but zero outgoing `supports` or `defines` edges (no backing evidence) is surfaced as a gap — the system generates a suggested question of the form "What evidence supports [node title]?"
- **FR-015**: System MUST support federation operations: publish a namespace to a registry, subscribe to a remote namespace, sync updates with authority-aware conflict resolution.
- **FR-016**: System MUST implement all data operations (graph CRUD, traversal, ingest, lint, sync, render, federation, auth) directly in the CLI. The CLI is the backbone of the system — all logic lives here, not delegated to scripts.
- **FR-032**: System MUST provide a library of Bash/PowerShell scripts that chain CLI commands together for multi-step automated workflows (e.g., a full ingest pipeline). Scripts are convenience automation helpers for the agent, not the execution engine. Any operation a script performs MUST also be achievable step-by-step via individual CLI commands.
- **FR-017**: System MUST expose all CLI operations as MCP JSON-RPC tools so any MCP-compatible agent can invoke them natively.
- **FR-018**: System MUST support a project-level context file (`.ikai-context.yaml`) that specifies which namespaces to mount and their read/write permissions.
- **FR-019**: System MUST use a centralized cloud data store as the canonical source of truth for the full knowledge graph (all namespaces, nodes, edges, and raw sources).
- **FR-020**: System MUST apply temporal decay to confidence scores — claims without recent supporting sources should have lower confidence over time. Confidence is computed on-the-fly by the lint engine using the formula `confidence(t) = base_confidence × 0.95 ^ (days_since_last_confirmed / 30)` where `days_since_last_confirmed = (now - last_confirmed_at) / 86400`. The lint engine reads `last_confirmed_at` from each node (see FR-001) — NOT `updated_at`, so cosmetic edits (title/body changes) do not reset the decay clock. Confidence is NOT a stored field that requires background updates; it is computed at lint time only. The stored `confidence` field records the initial value set at creation.
- **FR-027**: System MUST maintain local scoped projections at `~/.ikai-data/` containing only the namespaces mounted by the current project or user session, cached from the cloud store for fast access.
- **FR-028**: System MUST sync writes from local projections back to the cloud store, and pull updates from the cloud store into local projections when namespaces are mounted or sync is invoked.
- **FR-029**: System MUST authenticate users via OAuth (GitHub, Google, or similar providers). The authenticated identity determines the user's namespace root (e.g., GitHub username `alice` maps to `@alice/*`).
- **FR-030**: System MUST verify namespace ownership on the cloud store — only the authenticated owner (or explicitly granted collaborators) can write to a namespace. Verification happens server-side, not client-side.
- **FR-031**: System MUST allow read-only access to locally cached namespace projections when the cloud store is unreachable. All write operations MUST be blocked with a clear connectivity error until the cloud store is available again.
- **FR-021**: System MUST support link prediction to suggest missing edges between nodes that share many common neighbors.
- **FR-022**: System MUST support graph diff to detect exactly what changed between two graph states (on ingest, sync, or between versions).
- **FR-023**: System MUST support transitive reduction as a lint pass to collapse redundant edges that can be inferred transitively.
- **FR-024**: System MUST provide a VS Code webview panel that renders an interactive visual graph of nodes and edges with pan, zoom, click-to-inspect, and filtering capabilities.
- **FR-025**: System MUST allow users to select nodes in the graph panel and attach them as context to Copilot Chat conversations (drag-to-chat or explicit attach action).
- **FR-026**: System MUST update the graph visualization in response to graph mutations (ingest, add, remove) without requiring a manual refresh. The VS Code extension host achieves this by polling `ikai graph --namespace <ns> --json` at a configurable interval (default: 10 seconds) and pushing the refreshed graph data to the webview via postMessage. The extension MUST NOT connect directly to the Supabase real-time channel — all graph data flows through the CLI layer.
- **FR-033**: System MUST provide commands to accept or reject open proposals. `ikai propose accept <proposal-id>` applies the proposed change to the target namespace (if the current user now has write authority), marks the proposal node `status = ACCEPTED`, and **deletes** the `proposes_change_to` edge — the proposal node itself is the historical record. `ikai propose reject <proposal-id>` marks the proposal node `status = REJECTED`, records a rejection reason in the operation log, and deletes the `proposes_change_to` edge. No new edge types are introduced; FR-004's type enum is unchanged.

### Key Entities

- **Node**: An indivisible unit of knowledge — a concept, entity, claim, source reference, open question, or synthesis. Has a type, belongs to a namespace, carries a confidence score, and contains markdown body content. Connected to other nodes via typed edges.
- **Edge**: A typed, weighted relationship between two nodes. Carries authorship, namespace ownership, and a semantic type that describes the nature of the relationship (supports, contradicts, extends, etc.).
- **Namespace**: An authority boundary that governs who can read and write a group of nodes and edges. Follows the pattern `@owner/topic`, where `owner` is derived from the user's OAuth identity (e.g., GitHub username). A user owns their namespaces and can subscribe to others as read-only or with granted collaborator access. Ownership is verified server-side by the cloud store.
- **Source**: An immutable raw document (paper, article, transcript, etc.) that was ingested. Referenced by nodes as provenance. Never modified after storage.
- **Proposal**: A special node type created when an agent attempts to write to a namespace it doesn't own. Links to the target node via a `proposes_change_to` edge and contains the suggested change.
- **Registry**: A catalog of published namespaces available for subscription. Contains metadata about each namespace (owner, description, version, last updated).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can ingest a new source document and see structured nodes, edges, and rendered wiki pages within a single agent conversation turn.
- **SC-002**: Repeated ingestion of related sources produces a graph where concepts are merged and enriched rather than duplicated — duplicate node rate below 5% for sources covering overlapping topics.
- **SC-003**: An agent can assemble relevant context for a user question by traversing the graph in under 3 seconds for graphs up to 10,000 nodes.
- **SC-004**: The lint operation detects 100% of orphan nodes, 100% of cycles in derivation chains, and surfaces stale claims older than a configurable threshold.
- **SC-005**: Namespace authority enforcement has zero bypass paths — every write to a read-only namespace produces a proposal, never a direct mutation.
- **SC-006**: A user can go from zero to a meaningful 50+ node knowledge graph within 10 source ingestions, demonstrating compounding value.
- **SC-007**: Federation sync correctly merges non-conflicting updates and surfaces all conflicts as proposals with no silent data loss.
- **SC-008**: Any MCP-compatible AI agent can perform all IKAI operations without agent-specific customization — the MCP skill is the only integration point needed.
- **SC-009**: The knowledge graph remains fully functional and queryable even when no codebase is open — it operates as a standalone global resource.
- **SC-010**: Graph traversal queries (BFS, shortest path, hub identification) return correct results as verified against known graph structures in test cases.
- **SC-011**: A user can visually browse their knowledge graph in a VS Code panel, click any node to see its details, and attach selected nodes as context to a Copilot Chat conversation within 2 interactions.

## Assumptions

- The CLI (`ikai`) is the backbone of the system. All data operations — graph CRUD, traversal algorithms, ingest, lint, sync, federation, auth — are implemented directly in the CLI. The CLI is the single source of behavioral truth.
- Scripts (Bash/PowerShell) are multi-step automation helpers that chain CLI commands together for routines the agent needs to run repeatedly (e.g., a full ingest pipeline). They do not own any logic that the CLI does not already expose.
- The MCP Skill is a thin adapter layer that translates agent tool calls into CLI command invocations. It contains no graph logic.
- The VS Code extension is purely a visualization and interaction layer. It reads graph data from the CLI and displays it. It contains no graph logic.
- The primary interaction model is through AI agent chat interfaces (Copilot Chat, Claude Code, Cursor, etc.) — direct CLI usage by humans is also a first-class supported workflow.
- The canonical data store is a centralized cloud service. `~/.ikai-data/` on the user's local machine is a cache of mounted namespace projections, not the source of truth. The cloud store design (provider, protocol, auth) is a planning-phase decision.
- The system targets individual knowledge workers and small teams initially — large-scale multi-tenant deployment is out of scope for v1. Team collaboration is achieved via namespace grants: one person owns a namespace and grants write access to collaborators. Org-level or team-owned namespace patterns (e.g., `@myorg/topic`) are out of scope for v1; the `@owner/topic` pattern with individual OAuth identity as `owner` is the only supported namespace form.
- Raw source ingestion assumes markdown or plain text input. PDF parsing, image OCR, and other format conversions are out of scope for v1.
- The LLM agent is responsible for the "thinking" (reading sources, deciding what concepts to extract, reasoning about relationships). The system provides the structured operations and enforces rules — it does not embed its own LLM.
- Cross-platform support (Linux and macOS at minimum) is expected. Windows support via PowerShell scripts is a parallel concern.
- The federation registry for v1 is a simple file-based or git-based mechanism. A hosted public registry (npm-style) is a future phase.
- Performance targets assume local storage with a graph database engine. Network latency for federation sync is acceptable at the level of seconds, not milliseconds.
- The MCP skill follows the standard MCP JSON-RPC protocol. No proprietary agent extensions are required.
- User identity is established via OAuth providers (GitHub, Google). No custom account system is built. The authenticated username is the namespace root.
- When offline (cloud store unreachable), the system is read-only against locally cached projections. No offline write capability — this simplifies consistency and avoids merge conflicts.
