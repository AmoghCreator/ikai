# ikai Development Guidelines

















































































































































- **Filing back without `ikai render`**: After `ikai add node`, the wiki does not update until `ikai render` runs. Always re-render after adding a synthesis node.
- **Using `ikai traverse` for ingest or mutations**: `ikai traverse` is read-only. All writes go through `ikai add`, `ikai update`, `ikai ingest`, or `ikai remove`.
- **Citing wiki pages instead of nodes**: Wiki pages are rendered projections, not canonical sources. Citations must reference graph nodes (by title + short ID), not wiki page URLs or file paths.
- **Skipping `wiki/index.md` and going straight to `ikai traverse`**: Without the content catalog, the starting node is guessed — a wrong starting node produces a completely irrelevant traversal. Always read `wiki/index.md` first.
- **Starting traversal at depth 3**: Always start with `--depth 1`. Read results. Only go deeper into specific branches that matter. Bulk-loading the graph wastes context.
- **Working with raw UUIDs**: Use node titles for reasoning. Use `ikai resolve` or `ikai search` to get short IDs (8-char) for commands. Never put full UUIDs in prose or reasoning.
## Common Pitfalls
- **Developer asks "save this" mid-answer**: Create the synthesis node immediately — do not ask them to re-dictate.
- **Very large graph / traversal returns hundreds of nodes**: Narrow to `--depth 1` first, then drill into promising branches selectively.
- **wiki/index.md is missing or empty**: Ask the developer to run `ikai render` first.
- **Contradictory nodes**: Surface both claims and ask the developer which is authoritative.
- **No relevant nodes in the graph**: Say so clearly. Offer to ingest a source. Never hallucinate.
## Edge Cases

## LLM-Friendly CLI Usage

All CLI commands support `--llm` for compact, title-centric output optimised for LLM context windows. The `--llm` flag:
- Replaces full UUIDs with 8-char short IDs
- Adds `_label` fields with `"Title (shortId) [type]"` format
- Truncates body/snippet fields to 150 chars
- Drops timestamp fields (`created_at`, `updated_at`, `last_confirmed_at`)

**Always use `--llm` when running CLI commands.** Example:
```bash
ikai search "knowledge graph" --llm
ikai traverse <short-id> --algo bfs --depth 1 --llm
ikai explain <short-id> --llm
ikai hubs --namespace <ns> --limit 5 --llm
```

### Title-to-ID Resolution

Use `ikai resolve` to convert titles to short IDs:
```bash
ikai resolve "CAP Theorem" --llm          # fuzzy match, top 5
ikai resolve "CAP Theorem" --exact --llm  # exact match
```

### Iterative Traversal Pattern

1. `ikai explain <id> --llm` — understand the node first
2. `ikai traverse <id> --algo bfs --depth 1 --llm` — immediate neighbourhood
3. Read results. Pick the most promising branch.
4. `ikai traverse <branch-id> --algo dfs --depth 2 --llm` — drill deeper only where needed

Never start with `--depth 3`. Work outward incrementally.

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

### Four Operational Loops

| Loop | CLI entry point | When to use |
|------|----------------|-------------|
| **Ingest** | `ikai ingest <file>` | Developer provides a new source document to add to the knowledge base |
| **Connect** | `ikai search` + `ikai analyse` + `ikai add edge` | After ingest, link new nodes into the existing graph; or on demand to discover missed connections |
| **Query** | `ikai resolve` + `ikai explain` + `ikai traverse` (after reading `wiki/index.md`) | Developer asks a question that should be answered from the graph |
| **Maintenance** | `ikai lint` | Developer wants to health-check the graph (stale nodes, orphans, backlinks, transitive redundancy) |

### Navigation Artifact Rule

> Before answering any question from the graph, the agent **MUST** read `wiki/index.md` first to identify which wiki pages and node IDs cover the topic. Skipping this step risks traversing an irrelevant subgraph or missing the correct starting node entirely.
>
> After completing an ingest or maintenance session, consult `wiki/log.md` for the session entry and use it to summarise what changed.

<skills>
<skill>
<name>ikai-ingest-workflow</name>
<description>REQUIRED for running an ikai ingest session. Use when adding a source document to the knowledge base. Triggers: ikai ingest, ingest session, add source, process article, add to wiki, add to knowledge base. Excludes query, maintenance, and connection-finding operations.</description>
<file>.github/skills/ikai-ingest-workflow/SKILL.md</file>
</skill>
<skill>
<name>ikai-query-workflow</name>
<description>REQUIRED for answering questions from the ikai knowledge base. Use when a developer asks a question from the graph. Triggers: ikai traverse, query wiki, what do I know about, search my wiki, find connections between, answer from graph, what does the wiki say. Excludes ingest, maintenance, and connection-finding operations.</description>
<file>.github/skills/ikai-query-workflow/SKILL.md</file>
</skill>
<skill>
<name>ikai-connect-workflow</name>
<description>REQUIRED for finding and creating connections between nodes in the knowledge graph. Use after ingest to link new nodes, or on demand to discover missed connections. Triggers: connect nodes, find connections, link documents, cast the net, cross-namespace connections, connect these documents, relate nodes, missed links, what connections am I missing, link up the graph. Excludes ingest (document processing), query (answering questions), and structural health (stale/orphan/backlink).</description>
<file>.github/skills/ikai-connect-workflow/SKILL.md</file>
</skill>
<skill>
<name>ikai-maintenance-workflow</name>
<description>REQUIRED for running an ikai maintenance session. Use when health-checking the graph or resolving stale/orphan/backlink issues. Triggers: ikai lint, maintenance session, health check, stale nodes, orphan nodes, backlinks, clean up wiki, fix graph, graph health. Excludes ingest, query, and connection-finding operations.</description>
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
