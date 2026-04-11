# Feature Specification: ikai LLM Wiki Workflow

**Feature Branch**: `002-skill-md-flow`  
**Created**: 2026-04-10  
**Status**: Draft  
**Input**: User description: "where is the skill.md stuff ? we need to have a skill flow for our project, like we have in specify constitution->specify->plan ... etc" — subsequently refined by LLM Wiki reference pattern: build ikai as a persistent, compounding knowledge base operated by an AI agent across three loops (ingest, query, maintenance).

## Clarifications

### Session 2026-04-10 (original — speckit.skill authoring command)

- Q: Which structure governs the SKILL.md schema — research Decision 2 headings or the `applyTo` field from FR-002? → A: Research Decision 2 wins; no `applyTo` field (updated FR-002)
- Q: When `copilot-instructions.md` has no `<skills>` block, should the workflow auto-create it or fail? → A: Auto-create before `<!-- MANUAL ADDITIONS START -->` marker (updated FR-003)
- Q: Given the "lightweight" intent, should P3 (update/retire) be in v1 scope? → A: P3 scoped to v2; update patches body only, retire is manual git in v1
- Q: Update flow model — full regeneration, patch-only, or manual edit? → A: Patch-only; slug, frontmatter, and registry entry preserved (updated US3, FR-005)
- Q: Overlapping trigger keywords — warn-and-proceed, block, or silent? → A: Warn with conflict summary then proceed; agent disambiguates at load time (resolved edge case)

### Session 2026-04-10 (pivot — LLM Wiki workflow)

- Q: What should this feature deliver — a skill authoring command, or operational workflow skills for ikai itself? → A: Operational workflow skills for ikai (no authoring command); spec rewritten to reflect the LLM Wiki pattern
- Q: Should `copilot-instructions.md` be extended with ikai-specific LLM Wiki schema conventions? → A: Yes — schema + skills together (Option B); schema teaches agent the conventions, skills teach the three loops
- Q: What is the primary audience for the skills — developer or agent? → A: Agent operating on behalf of developer (agent-first framing throughout)
- Q: Disposition of existing graph-traversal and ingest-pipeline skills? → A: kept as implementation-reference (supporting); new workflow skills are primary entry points
- Q: Feature name? → A: "ikai LLM Wiki Workflow" — three operational loops (ingest, query, maintenance) + schema extension

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Agent Runs an Ingest Session (Priority: P1)

A developer has a new source document (article, paper, meeting notes, research export) they want to add to their ikai knowledge base. They tell Copilot to ingest it. The agent knows the full ingest loop: run `ikai ingest`, handle dedup candidates, render updated wiki pages, check what changed, and log the session. No manual file editing required — the agent does all the maintenance work.

**Why this priority**: Ingest is the growth mechanism of the knowledge base. Without a clear ingest workflow the agent can follow, sources accumulate without being integrated, defeating the LLM Wiki pattern entirely.

**Independent Test**: Drop a markdown article into the project and ask the agent to ingest it. The agent runs `ikai ingest <file>`, handles any dedup prompts, runs `ikai render`, and reports which wiki pages were created or updated. Testable with a single source file on a fresh namespace.

**Acceptance Scenarios**:

1. **Given** a developer provides a source file path, **When** the agent runs the ingest loop, **Then** the source is stored, nodes are extracted, wiki pages are rendered, and the agent summarises what was added and what existing pages were updated.
2. **Given** the ingest encounters a near-duplicate node (title similarity above threshold), **When** the agent presents the dedup candidates, **Then** the developer can confirm merge, skip, or create new — and the final graph state reflects their choice.
3. **Given** the agent completes ingest, **When** the developer asks "what was just added?", **Then** the agent can read `wiki/log.md` and report the session entry with timestamp and affected pages.

---

### User Story 2 - Agent Answers a Question Using the Wiki (Priority: P2)

A developer asks a factual or analytical question against their knowledge base. The agent navigates the wiki — reading `wiki/index.md` to orient, using `ikai traverse` to explore the graph neighbourhood of relevant nodes, and synthesising a grounded answer with citations. If the answer is valuable, the agent files it back into the graph as a new node so the insight compounds.

**Why this priority**: The query loop is the direct value return on all ingest work. Without it, ikai is a write-only database. The "file answers back" behaviour is what turns one-off questions into durable knowledge.

**Independent Test**: Ask the agent a question that requires connecting two or more existing nodes (e.g. "what themes connect these two articles I ingested?"). The agent reads the wiki, traverses the graph, returns a cited answer, and optionally creates a new synthesis node. Testable against any two-or-more-node namespace.

**Acceptance Scenarios**:

1. **Given** a developer asks a question, **When** the agent answers using the wiki, **Then** every factual claim is backed by a node citation (node ID or title + namespace).
2. **Given** an answer requires connecting multiple concepts, **When** the agent synthesises a response, **Then** it reads `wiki/index.md` first to identify relevant pages, then uses `ikai traverse` to confirm graph relationships before asserting them.
3. **Given** the answer is a valuable synthesis, **When** the developer says "save this", **Then** the agent creates a new node via `ikai add` and renders the updated wiki — the insight is now part of the graph, not just chat history.

---

### User Story 3 - Agent Runs a Maintenance Session (Priority: P3)

The developer asks the agent to health-check the knowledge base. The agent runs `ikai lint`, interprets each issue type, and works through a resolution playbook: confirming stale nodes, connecting orphans, adding missing backlinks, or flagging gaps for the developer to fill. The wiki is healthier after every maintenance session.

**Why this priority**: Without maintenance, a knowledge base degrades — stale claims go unchecked, orphan nodes pile up, contradictions between sources accumulate silently. The LLM Wiki pattern's key advantage over static wikis is that maintenance is cheap because the agent does it.

**Independent Test**: Given a namespace with at least one stale node, one orphan, and one missing backlink, ask the agent to lint and fix. The agent runs `ikai lint`, presents each issue with a recommended action, and applies the developer's confirmed choices. Testable against any namespace with more than ~5 nodes.

**Acceptance Scenarios**:

1. **Given** `ikai lint --stale` returns results, **When** the agent presents them, **Then** each stale node shows the decayed confidence, days since last confirmation, and a recommended action (confirm, update body, or remove).
2. **Given** `ikai lint --orphans` returns orphan nodes, **When** the agent presents them, **Then** each orphan shows its title and the agent suggests at least one candidate edge to connect it based on content similarity.
3. **Given** a maintenance session completes, **When** the agent re-renders, **Then** the lint report improves — fewer issues than before the session.

---

### Edge Cases

- **Source too large for a single ingest call**: If a source would produce more than ~20 nodes in one pass, the agent should split the ingest into sections and ingest one section at a time, staying involved with the developer between sections.
- **All nodes are orphans** (new namespace): The graph has no edges yet. `ikai lint --orphans` would flag everything. The agent should recognise this as a "first ingest" state and skip orphan lint until at least 5 nodes exist.
- **Query has no relevant nodes in the graph**: The wiki does not contain information about the topic. The agent must say so clearly and offer to ingest a source that would cover it — not hallucinate an answer.
- **Ingest creates a node that immediately contradicts an existing node**: The agent must flag the contradiction explicitly, not silently overwrite. The developer decides which claim wins.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST have a documented ingest loop workflow that an agent can follow step-by-step: `ikai ingest <file>` → dedup review → `ikai render` → log entry → summary to developer.
- **FR-002**: The ingest workflow MUST include explicit dedup handling: when title-similarity candidates are found, the agent MUST present them to the developer and wait for a decision before proceeding.
- **FR-003**: The system MUST have a documented query loop workflow: read `wiki/index.md` → `ikai traverse` for graph context → synthesise answer with node citations → optionally `ikai add` the answer back as a synthesis node.
- **FR-004**: Every agent answer that makes factual claims MUST cite the node(s) it drew from (by title and namespace). Uncited claims are not acceptable.
- **FR-005**: The system MUST have a documented maintenance loop workflow driven by `ikai lint`, with a resolution playbook for each lint type: stale → confirm or remove; orphan → connect or archive; backlink → add edge; transitive-redundancy → remove edge.
- **FR-006**: The maintenance workflow MUST preserve developer agency — the agent proposes resolutions but the developer confirms each before the graph is mutated.
- **FR-007**: The `copilot-instructions.md` schema MUST document the LLM Wiki conventions for ikai: the three-layer architecture (raw sources, wiki rendered pages, graph), the three operational loops, and the rule that wiki pages are rendered artifacts (never hand-edited).
- **FR-008**: Three workflow skills MUST exist under `.specify/skills/`: `ikai-ingest-workflow`, `ikai-query-workflow`, `ikai-maintenance-workflow`. Each must follow the five-section SKILL.md structure.
- **FR-009**: Existing implementation-reference skills (`graph-traversal`, `ingest-pipeline`) MUST be retained and repositioned as supporting reference in the `<skills>` block, with trigger descriptions that prevent them from being loaded for workflow-level questions.
- **FR-010**: The `wiki/index.md` and `wiki/log.md` files MUST be referenced in the schema and workflow skills as the primary navigation artifacts. The agent MUST read `wiki/index.md` before answering any query.

### Key Entities

- **Ingest loop**: The sequence of operations that integrates a raw source file into the knowledge graph and updates the wiki.
- **Query loop**: The sequence of operations that answers a question using the wiki and optionally files the answer back as a graph node.
- **Maintenance loop**: The sequence of operations that detects and resolves graph health issues (stale, orphans, backlinks, transitive reduction).
- **Schema**: The section of `copilot-instructions.md` that documents ikai-specific LLM Wiki conventions — the three layers, three loops, and wiki page rules.
- **Workflow skill**: A `SKILL.md` file that teaches the agent how to execute one of the three operational loops end-to-end.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An agent can execute a complete ingest session (source → rendered wiki pages → log entry) in a single conversation turn without asking the developer for guidance on procedure.
- **SC-002**: An agent answering a wiki query cites at least one node per factual claim — zero uncited assertions in any answer drawn from the graph.
- **SC-003**: An agent running a maintenance session reduces the lint issue count by at least 1 issue per confirmed developer action — no maintenance run that makes the wiki worse.
- **SC-004**: The schema section of `copilot-instructions.md` is sufficient for a fresh Copilot session (no prior context) to understand the three-layer architecture and which operation to use for which task.
- **SC-005**: All three workflow skills and both implementation-reference skills are loaded correctly by Copilot when their trigger keywords appear in a developer message.

## Assumptions

- ikai is the knowledge base engine (nodes, edges, namespaces, render, lint, traverse); the agent is the operator; the developer is the curator and decision-maker.
- `wiki/index.md` and `wiki/log.md` are maintained by `ikai render` and serve as the agent's primary navigation surface.
- The developer uses VS Code with Copilot Chat; the wiki output is browsable in an editor (Obsidian-style side-by-side view is aspirational but not required for v1).
- Raw sources (the files passed to `ikai ingest`) are immutable — the agent reads them to extract knowledge but never modifies them.
- The agent does not write wiki pages directly — it uses `ikai render` to regenerate them from graph state. This is the core invariant of the LLM Wiki pattern applied to ikai.
- `graph-traversal` and `ingest-pipeline` implementation-reference skills from the previous implementation attempt are kept — they describe the internals and are useful when the agent is debugging or extending the codebase itself.
