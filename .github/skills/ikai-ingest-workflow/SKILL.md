---
name: ikai-ingest-workflow
description: "REQUIRED for running an ikai ingest session. Use when a developer asks to add a source document to their knowledge base, process an article, or grow the wiki. Triggers: ikai ingest, ingest session, add source, process article, add to wiki, add to knowledge base, ingest this file. Excludes query and maintenance operations (use ikai-query-workflow or ikai-maintenance-workflow instead). Excludes debugging ingest pipeline code (use ingest-pipeline skill)."
---

# ikai Ingest Workflow Skill

## When This Skill Applies

**USE FOR:**
- Developer provides a source file path and asks to add it to the knowledge base
- Any phrase like "ingest this", "add to my wiki", "process this article/paper/notes", "add to knowledge base"
- Running `ikai ingest <file>` as part of a session
- After `ikai ingest`, running `ikai render` and reading `wiki/log.md` to validate the result

**DO NOT USE FOR:**
- Answering questions from the graph (use `ikai-query-workflow`)
- Running health checks or lint (use `ikai-maintenance-workflow`)
- Debugging or extending ingest pipeline source code in `packages/cli/src/ingest/` (use `ingest-pipeline` skill)

## Core Knowledge

### The Ingest Loop (Step-by-Step)

Execute these steps in order. The agent handles all file I/O — the developer only makes decisions at the dedup confirmation step.

**Step 0 — Detect the active namespace, then verify format and mount status**

Before doing anything else, determine the active namespace from the workspace. Read `.ikai-context.yaml` in the current workspace root (or walk up the directory tree to find it). The first entry under `mount_namespaces:` is the active namespace.

```bash
# Read .ikai-context.yaml from the workspace root — no CLI command needed, just read the file
# Example content:
# mount_namespaces:
#   - @devuser/karpgist   ← this is the active namespace
# readonly_namespaces: []
```

**Never guess or invent the namespace. Never default to `@owner/project`.** If `.ikai-context.yaml` is missing, run `ikai mount --namespace <ns>` (the developer must confirm `<ns>`) — this creates the file and mounts the namespace in one step.

Once detected, use that namespace for ALL subsequent commands. Then verify format and mount status:

Namespaces must be fully lowercase: `@owner/project` (e.g. `@devuser/karpgist`). Uppercase letters, spaces, and special characters (except `-` and `_`) are rejected. Correct the namespace before proceeding.

```bash
ikai graph --status --namespace @owner/project
```
If the namespace is not mounted, run `ikai mount --namespace @owner/project` first.

**Step 1 — Produce the extraction JSON**

`ikai ingest` requires `--extracted <json-path>`. The CLI does **not** perform AI extraction itself — the agent must produce the extraction JSON before calling `ikai ingest`.

Read the source document and generate an extraction JSON file at `raw/<source-name>.extraction.json` in this schema:

```json
{
  "source_path": "./raw/source-file.md",
  "proposed_nodes": [
    {
      "title": "Section Heading Title",
      "type": "section",
      "body": "Full verbatim content of this section.",
      "section_index": 1,
      "heading_level": 2
    },
    {
      "title": "Subsection Title",
      "type": "section",
      "body": "Full verbatim content of this subsection.",
      "section_index": 2,
      "heading_level": 3,
      "parent_section_title": "Section Heading Title"
    }
  ],
  "proposed_edges": [
    {
      "from_title": "Section A",
      "to_title": "Section B",
      "type": "supports",
      "weight": 0.8
    },
    {
      "from_title": "Section A",
      "to_id": "existing-node-uuid-from-search",
      "type": "supports",
      "weight": 0.7
    }
  ]
}
```

**Extraction rules — non-negotiable:**
- **Every heading-delimited section becomes exactly one `section` node.** No section may be omitted.
- Use the heading text verbatim as `title`. Include the full section body unchanged as `body`.
- Set `section_index` to the sequential position in the document (1-based).
- Set `heading_level` to the Markdown heading level (1=`#`, 2=`##`, 3=`###`, etc.).
- Set `parent_section_title` to the nearest ancestor section's title (omit if top-level).
- There is no node count limit — if the document has 40 sections, produce 40 `section` nodes.
- Do NOT add other node types during Step 1. Synthesised `concept`, `claim`, and `entity` nodes go in a separate ingest pass.

`proposed_edges` supports two forms:
- **Intra-document edge** — use `to_title` (title of another node in this extraction batch)
- **Cross-graph edge** — use `to_id` (UUID of an existing node found via `ikai search`); `to_title` is omitted

Valid node types: `concept`, `claim`, `entity`, `source`, `synthesis`, `section`.  
Valid edge types: `contradicts`, `supports`, `defines`, `extends`, `derived_from`, `mentions`, `proposes_change_to`.

> **Auto-created edges**: The CLI automatically creates `derived_from` edges from every node to the source node, and `extends` edges from each child section to its `parent_section_title`. Do NOT add these to `proposed_edges`.

**Step 1.5 — Cross-graph relation discovery (MANDATORY — do not skip)**

Before writing the final extraction JSON, the agent MUST search the full knowledge graph for nodes that are conceptually related to the proposed nodes. This is what connects newly ingested content to the rest of the network — without this step, every ingest is an isolated island.

**Procedure:**

1. From the `proposed_nodes` titles and bodies, extract 3–8 high-signal keywords or short phrases (noun phrases, named concepts, technical terms — not generic words like "data" or "system").

2. For each keyword, run:
   ```bash
   ikai search "<keyword>" --json
   ```
   The results span **all namespaces and all users** in the database.

3. For each returned node that is semantically related to one of your proposed nodes, decide:
   - Is there a meaningful relationship? If yes, determine the edge type from the valid set: `contradicts | supports | defines | extends | derived_from | mentions | proposes_change_to`
   - Use `to_id` (the existing node's UUID from the search result) in the edge — not `to_title`

4. Add those cross-graph edges to `proposed_edges` alongside the intra-document edges.

**Example:**
```bash
# Proposed node: "Attention Mechanism"
ikai search "attention mechanism" --json
ikai search "transformer architecture" --json
ikai search "self-attention" --json
# → returns nodes from other users' namespaces, e.g.:
#   [a3f1...] "Transformer Architecture" (@bob/ml-notes) [concept]
#   [c9d2...] "Scaled Dot-Product Attention" (@alice/papers) [concept]
```
Then add to `proposed_edges`:
```json
{ "from_title": "Attention Mechanism", "to_id": "a3f1...", "type": "extends", "weight": 0.85 },
{ "from_title": "Attention Mechanism", "to_id": "c9d2...", "type": "supports", "weight": 0.80 }
```

**Rules for cross-graph edges:**
- Only add an edge if the relationship is meaningfully justified — not every keyword match warrants a link
- Prefer `supports`, `extends`, `mentions` for broadly related nodes; use `contradicts` only if the content genuinely conflicts; use `derived_from` if the existing node is a direct conceptual ancestor
- Do not add cross-graph edges for `source`-type nodes — only for `concept`, `claim`, `entity`, `synthesis`, `section`
- If `ikai search` returns 0 results for all keywords, proceed without cross-graph edges and note this in the session log

**Step 2 — Run ingest**
```bash
ikai ingest ./raw/source-file.md \
  --namespace @owner/project \
  --extracted ./raw/source-file.extraction.json
```
The CLI stores the raw source, computes SHA-256 content hash, runs Jaccard title similarity against the existing graph, creates nodes/edges, and outputs results including any dedup candidates.

**Step 3 — Handle dedup candidates** *(if any)*

If the CLI surfaces near-duplicate nodes (title similarity above the configured threshold), the agent MUST:
1. Present each candidate pair clearly: `new node title` vs `existing node title (node ID)`
2. State the similarity score
3. Ask the developer to choose for EACH candidate:
   - **merge** — fold the new content into the existing node (`ikai update node <id> --body ...`)
   - **skip** — discard this node from the ingest run
   - **new** — create as a distinct node (proceed as normal)

**The agent MUST NOT proceed past this step until the developer has responded for every candidate.** Proceeding without confirmation risks silent graph corruption.

**Step 4 — Render updated wiki pages**
```bash
ikai render --all --namespace @owner/project
```
Regenerates all wiki pages affected by the ingest. `wiki/index.md` and `wiki/log.md` are updated as derived artifacts. The agent MUST NOT edit these files directly — `ikai render` is the only permitted path.

**Step 5 — Confirm what changed**
```bash
# Read ~/.ikai-data/log.md to find the session entry
```
The most recent entry in `~/.ikai-data/log.md` will list: timestamp, source file ingested, nodes created/updated, and wiki pages regenerated.

**Step 6 — Report to developer**
Summarise: how many nodes were added, which existing nodes were updated or merged, and which wiki pages changed. Example:
> "Ingest complete. Added 3 nodes (2 concepts, 1 source). Updated wiki page 'Distributed Systems'. Session logged at 2026-04-10T14:23."

### Namespace Check (Before Ingest)

Before running `ikai ingest`, verify the namespace is mounted and uses the correct format. Namespaces must be lowercase `@owner/project`:
```bash
ikai graph --status --namespace @owner/project
```
If no namespace is active, run `ikai mount --namespace @owner/project` first. Never ingest into an unmounted namespace.

### What ikai ingest Produces

- A `source` node (type `source`) representing the file itself with its content hash
- One `section` node per heading-delimited section — every section, no exceptions
- `derived_from` edges from every node → source node (auto-created by the CLI)
- `extends` edges from each child section → its parent section (auto-created by the CLI)
- Any additional edges specified in `proposed_edges` (semantic relationships, cross-graph links)
- An entry appended to `~/.ikai-data/log.md` (the machine operation log)
- Wiki pages rendered per node under `wiki/` by the subsequent `ikai render --all` step

### After Ingest: What NOT to Do

- **NEVER** edit `wiki/index.md`, `wiki/log.md`, or any `wiki/*.md` directly
- **NEVER** insert nodes manually into the graph store — use `ikai ingest` or `ikai add`
- **NEVER** skip `ikai render --all --namespace <ns>` — the wiki is stale until render runs

## Edge Cases

- **New namespace / first ingest (no existing nodes)**: If this is the developer's first ingest into a namespace, `ikai lint --orphans` run afterward will flag every node (all are unconnected). This is expected behaviour. Skip orphan lint until at least 5 nodes exist and advise the developer: "Orphan lint is most useful after the graph has a few connected nodes."

- **Contradiction on ingest**: If an extracted node has content that conflicts with an existing node (e.g., a `claim` node that contradicts a stored claim), the agent MUST surface the conflict explicitly:
  > "The new node 'CAP theorem applies to all distributed systems' conflicts with existing node 'CAP theorem is a trade-off, not a universal constraint' (node ID: abc123). Which claim should win?"

## ikai Command Reference (Ingest-Relevant)

A quick reference for commands used in the ingest workflow.

### Namespace / mount

```bash
ikai graph --status --namespace @owner/project   # verify namespace is mounted
ikai mount --namespace @owner/project            # mount (and create .ikai-context.yaml)
```

### Ingest

```bash
ikai ingest <file> --namespace <ns> --extracted <json>
  # <file>       — path to the raw source document
  # --namespace  — target namespace (from .ikai-context.yaml)
  # --extracted  — path to the agent-produced extraction JSON
  # --json       — machine-readable output
```

### Search (to find cross-graph edges during Step 1.5)

```bash
ikai search "<keyword>" --json          # token-based: matches ANY word in the query
ikai search "<keyword>" --limit <n>     # default limit 30, max 100
# Results span ALL namespaces. Use node UUIDs as to_id in proposed_edges.
```

### Node mutations (used at dedup / merge step)

```bash
ikai add node --type <type> --title "<title>" --body "<body>" --namespace <ns>
  # Valid types: concept | claim | entity | source | synthesis | section

ikai update node <id> --body "<new body>"    # refresh an existing node's content
```

### Render (MANDATORY after ingest)

```bash
ikai render --all --namespace <ns>   # regenerate all wiki pages for the namespace
ikai render --namespace <ns>         # regenerate only changed pages
# NEVER edit wiki/*.md directly — always go through ikai render
```

### Edge types (valid set)

| Type | Direction | Meaning |
|------|-----------|---------|
| `derived_from` | child → parent | this node was extracted from / built on parent |
| `supports` | A → B | A provides evidence for B |
| `contradicts` | A → B | A conflicts with B |
| `defines` | A → B | A gives the definition of B |
| `extends` | A → B | A builds on or specialises B |
| `mentions` | A → B | A references B without stronger commitment |
| `proposes_change_to` | A → B | A is a proposal to modify B |

- **Source already ingested (same content hash)**: The CLI will detect the duplicate via SHA-256 content hash and report "source already ingested". Inform the developer and skip re-ingest unless they explicitly ask to re-process with updated content.

- **Ingest partially fails**: If the CLI exits with a non-zero code after extracting some nodes, do NOT run `ikai render` yet. Report the partial failure, show which nodes were stored and which failed, and ask the developer whether to proceed with a partial render or roll back.

## Common Pitfalls

- **Skipping `ikai render --all` after ingest**: The wiki is stale until render runs. Always run `ikai render --all --namespace <ns>` before reporting to the developer or reading `~/.ikai-data/log.md`.
- **Running `ikai render` before resolving all dedup candidates**: If any candidate was left undecided, the graph may contain duplicate nodes. Complete dedup review first.
- **Confusing "supporting reference" skills**: The `ingest-pipeline` skill describes the TypeScript source code internals. This skill (`ikai-ingest-workflow`) describes the operational workflow. They are different.
- **Missing the namespace mount check**: `ikai ingest` against an unmounted namespace will fail with an unhelpful error. Always verify with `ikai graph --status --namespace <ns>` first.
- **Uppercase in namespace**: Namespaces must be lowercase (`@owner/project`). `@devuser/KarpGist` → `@devuser/karpgist`. The error message now includes the corrected form.
- **Forgetting `--extracted`**: `ikai ingest` will refuse without `--extracted`. The agent must generate the extraction JSON (Step 1) before running the CLI.
- **Skipping Step 1.5 (cross-graph search)**: Every ingest that skips Step 1.5 creates an isolated island with no connections to the rest of the knowledge graph. Always run `ikai search` for the key concepts before finalising `proposed_edges`.
- **Using `to_title` for cross-graph edges**: `to_title` is only for nodes within the current extraction batch. For existing nodes found via `ikai search`, always use `to_id` with the node's UUID. Using `to_title` for a cross-graph edge will either silently create a duplicate node or fail to link correctly.
- **Skipping sections**: Every heading-delimited section MUST become a node. Do not omit sections that seem short or unimportant — completeness is the invariant.
- **Using invalid edge types**: Valid edge types are `contradicts | supports | defines | extends | derived_from | mentions | proposes_change_to`. Do not use `related_to` or `part_of` — the CLI will reject them with `VALIDATION_ERROR`.
