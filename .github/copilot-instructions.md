# ikai Development Guidelines

















































































































































- **Filing back without `ikai render`**: After `ikai add node`, the wiki does not update until `ikai render` runs. Always re-render after adding a synthesis node.- **Using `ikai traverse` for ingest or mutations**: `ikai traverse` is read-only. All writes go through `ikai add`, `ikai update`, `ikai ingest`, or `ikai remove`.- **Citing wiki pages instead of nodes**: Wiki pages are rendered projections, not canonical sources. Citations must reference graph nodes (by node ID or title + namespace), not wiki page URLs or file paths.- **Skipping `wiki/index.md` and going straight to `ikai traverse`**: Without the content catalog, the starting node is guessed — a wrong starting node produces a completely irrelevant traversal. Always read `wiki/index.md` first.## Common Pitfalls- **Developer asks "save this" mid-answer**: Keep the synthesis text ready. Create the synthesis node immediately after the developer confirms (Step 4), do not ask them to re-dictate the answer.- **Very large graph / traversal returns hundreds of nodes**: If BFS returns more nodes than can fit in a useful context window, narrow with `--depth 1` first, then explore promising subgraphs selectively rather than loading the entire neighbourhood at once.- **wiki/index.md is missing or empty**: This means `ikai render` has not been run on the current namespace. Ask the developer to run `ikai render` first, then retry the query.  > "The graph contains two conflicting claims: [claim A] (node: 'X') vs [claim B] (node: 'Y'). I cannot arbitrate between them — which do you want to treat as authoritative?"- **Contradictory nodes**: If traversal surfaces two nodes that make conflicting claims (edge type `contradicts` between them, or visibly contradictory body text), surface both to the developer:  Never hallucinate an answer. An admitted gap is better than a fabricated citation.    > "The knowledge base does not currently contain information about [topic]. Would you like me to ingest a source that covers it?"- **No relevant nodes in the graph**: If `wiki/index.md` does not list any page covering the topic, and `ikai traverse` returns zero nodes, the graph does not contain information about it. The agent MUST say so clearly:## Edge CasesReading it takes 10–30 seconds and prevents traversing the wrong subgraph.- Last-updated timestamp per subject- List of node IDs associated with each subject- Link to each subject's wiki page (e.g., `wiki/distributed-systems.md`)- Table of all subjects/topics covered in the wiki`wiki/index.md` is the content catalog rendered by `ikai render`. It typically contains:### What `wiki/index.md` Contains> "The CAP theorem (node: 'CAP Theorem', @amogh/infra) and Raft consensus (node: 'Raft Consensus', @amogh/infra) are connected through the 'Consistency Models' node (@amogh/infra, node ID: consistency-models-003). The CAP theorem establishes that consistency is one of the three trade-off axes; Raft is a protocol designed specifically to provide strong consistency under that constraint."**Step 3 answer**:```# Path: CAP Theorem → Consistency Models → Raft Consensus# Output: cap-theorem-001 → consistency-models-003 → raft-consensus-002ikai traverse --from cap-theorem-001 --to raft-consensus-002 --shortest-path# Step 2: Find shortest path between the two nodes# Node IDs: cap-theorem-001, raft-consensus-002# Found: 'Distributed Systems' page covers both topics# Step 1: Read wiki/index.md```bash**Scenario**: Developer asks "What connects the CAP theorem and the Raft consensus algorithm from my notes?"### Worked Example: Multi-Hop QueryAfter filing back, the synthesis is part of the permanent graph — future sessions can traverse to it and use it as a starting point.```ikai render# Re-render so the new node appears in the wikiikai add edge --from <synthesis-node-id> --to <source-node-id-2> --type derived_fromikai add edge --from <synthesis-node-id> --to <source-node-id-1> --type derived_from# Add edges from the synthesis node to the sources it drew from  --namespace @user/ns  --body "[synthesis text]" \  --title "Connection: [Topic A] and [Topic B]" \ikai add node --type synthesis \# Create the synthesis node```bashIf the answer is a valuable insight that connects multiple existing concepts and the developer wants it preserved:**Step 4 — Optionally file the answer back (synthesis node)**- Offer to ingest a source that would cover it- Acknowledge the gap: "The graph does not contain information about X"**Zero uncited assertions are acceptable.** If the answer requires a claim that cannot be traced to a specific node, either:> "[claim text] [node: '[title]', @namespace]"or inline:> "According to node **'[node title]'** (`@[namespace]/[path]`, node ID: `[id]`), ..."Every factual claim in the answer MUST be backed by a node citation. The citation format is:**Step 3 — Synthesise a cited answer**```ikai traverse --from <node-id> --bfs --depth 2 --json```bashUse `--json` flag to get structured output if parsing programmatically:```ikai traverse --from <node-id-a> --to <node-id-b> --shortest-path# Shortest path between two nodes (useful for "how are X and Y connected?")ikai traverse --from <node-id> --khop 2# K-hop neighbourhood (nodes within N hops of a starting point)ikai traverse --from <node-id> --dfs --depth 3# DFS from a starting node (follow a chain of reasoning)ikai traverse --from <node-id> --bfs --depth 2# BFS from a starting node (explore breadth-first, good for topic neighbourhood)```bashUsing the node IDs identified from `wiki/index.md`, run one or more traversal commands:**Step 2 — Traverse the relevant subgraph**```# Identify: which wiki pages cover the topic? What are the relevant node IDs?# The agent reads wiki/index.md — no CLI command needed, just read the file```bashWithout reading `wiki/index.md` first, the agent may traverse a wrong subgraph, start from the wrong node, or miss the most relevant content entirely.Before running any graph command, read `wiki/index.md`. This file is the content catalog generated by `ikai render`. It maps subjects to wiki page paths and lists node IDs per topic.**Step 1 — Read `wiki/index.md` (MANDATORY — do not skip)**### The Query Loop (Step-by-Step)## Core Knowledge- Implementing or debugging graph traversal source code in `packages/cli/src/graph/` (use `graph-traversal` skill)- Running health checks or lint (use `ikai-maintenance-workflow`)- Adding new source documents to the knowledge base (use `ikai-ingest-workflow`)**DO NOT USE FOR:**- Filing a synthesis answer back into the graph as a new node- Synthesising a cited answer from graph nodes (every claim must reference a node)- Running `ikai traverse` to explore the graph neighbourhood of a topic- Any phrase like "what do I know about", "search my wiki", "find connections between", "answer from the graph", "what does the wiki say about"- Developer asks a factual or analytical question and expects the answer to come from the knowledge base**USE FOR:**## When This Skill Applies# ikai Query Workflow Skill---description: "REQUIRED for graph traversal work in ikai. Use when implementing, debugging, or extending BFS, DFS, k-hop, shortest path, topo-sort, or cycle detection. Triggers: ikai traverse, bfs, dfs, khop, k-hop, shortest-path, topo-sort, cycles, adjacency, TraversalNode, AdjacencyList, packages/cli/src/graph/. Excludes graph store mutations (add/update/remove), ingest operations, and lint analysis."Auto-generated from all feature plans. Last updated: 2026-04-11

## Active Technologies
- TypeScript 5.x (Node.js 20 LTS) + `@supabase/supabase-js`, `@duckdb/node-api`, VS Code Extension API, `force-graph` (webview), Supabase Auth (GitHub/Google OAuth) (001-federated-knowledge-graph)
- Supabase (managed PostgreSQL + Row-Level Security) as cloud canonical store + DuckDB (`@duckdb/node-api`) for local projection cache at `~/.ikai-data/` (001-federated-knowledge-graph)
- Markdown (static documentation files) — no compiled TypeScript for this feature + None — SKILL.md files are static Markdown discovered by Copilot via `<skills>` XML registry (002-skill-md-flow)
- Git-tracked files at `.specify/skills/<slug>/SKILL.md` and `.github/copilot-instructions.md` (002-skill-md-flow)
- TypeScript 5.x (Node.js 20 LTS) + Commander 12.x (CLI), `@duckdb/node-api` 1.5.x (local query engine), `@supabase/supabase-js` 2.x (optional remote), `js-yaml` (YAML frontmatter parsing) (003-local-first-restructure)
- Local: `.ikai/graph.json` + `nodes/*.md` files + DuckDB for query. Remote: Supabase (PostgreSQL + RLS) (003-local-first-restructure)

- TypeScript 5.x (Node.js 20 LTS) + DuckDB (local projection), VS Code Extension API, OAuth libraries (GitHub/Google), force-graph (webview visualization) (001-federated-knowledge-graph)

## Project Structure

```text
src/
tests/
```

## Commands

npm test && npm run lint

## Code Style

TypeScript 5.x (Node.js 20 LTS): Follow standard conventions

## Recent Changes
- 003-local-first-restructure: Added TypeScript 5.x (Node.js 20 LTS) + Commander 12.x (CLI), `@duckdb/node-api` 1.5.x (local query engine), `@supabase/supabase-js` 2.x (optional remote), `js-yaml` (YAML frontmatter parsing)
- 002-skill-md-flow: Added Markdown (static documentation files) — no compiled TypeScript for this feature + None — SKILL.md files are static Markdown discovered by Copilot via `<skills>` XML registry
- 001-federated-knowledge-graph: Added TypeScript 5.x (Node.js 20 LTS) + `@supabase/supabase-js`, `@duckdb/node-api`, VS Code Extension API, `force-graph` (webview), Supabase Auth (GitHub/Google OAuth)


## ikai LLM Wiki

ikai is a persistent, compounding knowledge base operated by an AI agent across three loops.

### Three-Layer Architecture

| Layer | What it is | Managed by |
|-------|-----------|------------|
| **Raw sources** | Original files passed to `ikai ingest` — immutable after ingest | Developer (read-only) |
| **Graph** | Canonical node/edge store (cloud-primary, local projection at `~/.ikai-data/`) | `ikai` CLI — all mutations go through CLI commands |
| **Wiki** | Rendered Markdown projections at `wiki/` — `wiki/index.md` (content catalog) + `wiki/log.md` (session log) + per-subject pages | `ikai render` — NEVER hand-edited |

> **Core invariant**: Wiki pages are rendered artifacts. The agent MUST NOT edit `wiki/index.md`, `wiki/log.md`, or any `wiki/*.md` directly. Use `ikai render` to regenerate them from graph state.

### Three Operational Loops

| Loop | CLI entry point | When to use |
|------|----------------|-------------|
| **Ingest** | `ikai ingest <file>` | Developer provides a new source document to add to the knowledge base |
| **Query** | `ikai traverse` (after reading `wiki/index.md`) | Developer asks a question that should be answered from the graph |
| **Maintenance** | `ikai lint` | Developer wants to health-check the graph (stale nodes, orphans, backlinks, transitive redundancy) |

### Navigation Artifact Rule

> Before answering any question from the graph, the agent **MUST** read `wiki/index.md` first to identify which wiki pages and node IDs cover the topic. Skipping this step risks traversing an irrelevant subgraph or missing the correct starting node entirely.
>
> After completing an ingest or maintenance session, consult `wiki/log.md` for the session entry and use it to summarise what changed.

<skills>
<skill>
<name>ikai-ingest-workflow</name>
<description>REQUIRED for running an ikai ingest session. Use when adding a source document to the knowledge base. Triggers: ikai ingest, ingest session, add source, process article, add to wiki, add to knowledge base. Excludes query and maintenance operations and ingest code debugging.</description>
<file>.github/skills/ikai-ingest-workflow/SKILL.md</file>
</skill>
<skill>
<name>ikai-query-workflow</name>
<description>REQUIRED for answering questions from the ikai knowledge base. Use when a developer asks a question from the graph. Triggers: ikai traverse, query wiki, what do I know about, search my wiki, find connections, answer from graph, what does the wiki say. Excludes ingest and maintenance operations and graph traversal code debugging.</description>
<file>.github/skills/ikai-query-workflow/SKILL.md</file>
</skill>
<skill>
<name>ikai-maintenance-workflow</name>
<description>REQUIRED for running an ikai maintenance session. Use when health-checking the graph, finding missed links, or resolving stale/orphan/backlink issues. Triggers: ikai lint, ikai analyse link-predict, maintenance session, health check, missed links, find connections, stale nodes, orphan nodes, backlinks, clean up wiki, fix graph, graph health. Excludes ingest loop and query loop operations.</description>
<file>.github/skills/ikai-maintenance-workflow/SKILL.md</file>
</skill>
<skill>
<name>graph-traversal</name>
<description>Supporting reference skill. REQUIRED when implementing or debugging graph traversal code in packages/cli/src/graph/. Triggers: ikai traverse, bfs, dfs, khop, k-hop, shortest-path, topo-sort, cycles, adjacency, TraversalNode, AdjacencyList, packages/cli/src/graph/. Do not use for operational ikai workflows.</description>
<file>.github/skills/graph-traversal/SKILL.md</file>
</skill>
<skill>
<name>ingest-pipeline</name>
<description>Supporting reference skill. REQUIRED when implementing or debugging ingest pipeline code in packages/cli/src/ingest/ or lint code in packages/cli/src/lint/. Triggers: dedup, source-store, RawSource, content_hash, computeTitleSimilarity, packages/cli/src/ingest/, packages/cli/src/lint/. Do not use for operational ikai workflows.</description>
<file>.github/skills/ingest-pipeline/SKILL.md</file>
</skill>
</skills>

<!-- MANUAL ADDITIONS START -->
## Namespace Detection Rule (applies to ALL ikai workflows)

Before running any `ikai` command that accepts `--namespace`, the agent MUST determine the active namespace from `.ikai/config.yaml` — not from global config files, not by guessing, not by defaulting to `@owner/project`.

**Detection order:**
1. Read `.ikai/config.yaml` in the current workspace root (walk up the directory tree if needed)
2. The `namespace:` field is the active namespace
3. If the file is missing, ask the developer to run `ikai init <name>` — this creates the namespace directory and config

**Legacy support:** If `.ikai-context.yaml` exists but `.ikai/config.yaml` does not, the CLI reads from the old file with a deprecation warning. Encourage migration to `ikai init`.

**Common pitfall — using `~/.ikai-data/config.json` as the namespace source**: The config file stores Supabase connection credentials, not the active namespace. The active namespace for any given workspace is in `.ikai/config.yaml` in that workspace's directory tree.

**Common pitfall — using `~/.ikai-data/log.md` to infer namespace**: The log records past operations but is not a reliable source for the *current* active namespace. Always read `.ikai/config.yaml`.
<!-- MANUAL ADDITIONS END -->
