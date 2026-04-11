# Data Model: ikai LLM Wiki Workflow

**Branch**: `002-skill-md-flow` | **Date**: 2026-04-10
**Status**: Complete

This document describes the entities, relationships, and state definitions for
the three workflow skills and the schema section extension.

---

## 1. SKILL.md Entity

Each workflow skill (and each implementation-reference skill) is a single
Markdown file conforming to the following schema.

### Fields

| Field | Type | Required | Rules |
|-------|------|----------|-------|
| `name` | slug string | ✅ | lowercase, hyphenated; must match directory name |
| `description` | quoted string | ✅ | Must contain USE FOR / DO NOT USE FOR guidance; any value containing `:` must be quoted |
| heading | H1 string | ✅ | Top-level heading matching `name` slug in human-readable form |
| `## When This Skill Applies` | section | ✅ | Must list explicit trigger conditions and explicit exclusions |
| `## Core Knowledge` | section | ✅ | Domain instructions, patterns, worked examples |
| `## Edge Cases` | section | ✅ | Boundary conditions and ambiguous scenarios |
| `## Common Pitfalls` | section | Optional | Strongly recommended for workflow skills |

### Validation Rules

- `name` value MUST equal the parent directory name (e.g., `name: ikai-ingest-workflow` → `.specify/skills/ikai-ingest-workflow/SKILL.md`)
- `description` MUST include "REQUIRED for" or "Supporting reference" prefix
- `description` MUST include "Triggers:" keyword list
- `description` MUST include "Excludes" or "Do not use" exclusion clause
- YAML frontmatter MUST be delimited by `---` before and after

### Update Rules (v1 — patch-only)

- `name` slug: immutable — rename requires new file + delete old
- YAML frontmatter: preserved on update; only `description` text is patched
- `<skills>` registry entry: preserved on update; only `<description>` text is patched
- File body sections: freely replaceable on update

---

## 2. Workflow Skill Entities (3 instances)

### 2a. ikai-ingest-workflow

| Property | Value |
|----------|-------|
| Slug | `ikai-ingest-workflow` |
| File | `.specify/skills/ikai-ingest-workflow/SKILL.md` |
| Trigger context | Developer provides a source file path; says "ingest", "add to my knowledge base", "process this" |
| Trigger commands | `ikai ingest`, "ingest session", "add source", "process article", "add to wiki" |
| Exclusion | Not for debugging ingest pipeline code (use `ingest-pipeline`); not for answering questions (use `ikai-query-workflow`) |
| Loop | Ingest loop: `ikai ingest <file>` → dedup review → `ikai render` → log entry |
| Core invariant | Agent MUST NOT hand-edit any `wiki/*.md` file |

**Ingest loop state machine**:

```
START
  └─► ikai ingest <file>
        ├─ [dedup candidates found] ─► Present to developer → wait for decision
        │                               ├─ merge   → proceed with merged node
        │                               ├─ skip    → exit ingest for that node
        │                               └─ new     → proceed as new node
        └─ [no candidates] ─► Nodes extracted automatically
              └─► ikai render
                    └─► Read wiki/log.md last entry
                          └─► Report summary to developer
COMPLETE
```

### 2b. ikai-query-workflow

| Property | Value |
|----------|-------|
| Slug | `ikai-query-workflow` |
| File | `.specify/skills/ikai-query-workflow/SKILL.md` |
| Trigger context | Developer asks a factual/analytical question; says "search my wiki", "what do I know about", "find connections" |
| Trigger commands | `ikai traverse`, `ikai graph`, "query wiki", "answer from graph", "what does the wiki say" |
| Exclusion | Not for adding content (use `ikai-ingest-workflow`); not for debugging traversal code (use `graph-traversal`) |
| Loop | Query loop: read `wiki/index.md` → `ikai traverse` → synthesise cited answer → optionally `ikai add` |
| Core invariant | Every factual claim MUST cite a node ID or title + namespace; no uncited assertions |

**Query loop state machine**:

```
START
  └─► Read wiki/index.md                  ← MANDATORY first step
        └─► Identify relevant wiki pages + node IDs
              └─► ikai traverse --from <node-id> [--bfs|--dfs] [--depth N]
                    └─► Synthesise answer with node citations
                          ├─ [answer is valuable synthesis]
                          │     └─► Developer says "save this"
                          │           └─► ikai add node --type synthesis ...
                          │                 └─► ikai render
                          └─ [answer is informational only] ─► Return to developer
COMPLETE
```

### 2c. ikai-maintenance-workflow

| Property | Value |
|----------|-------|
| Slug | `ikai-maintenance-workflow` |
| File | `.specify/skills/ikai-maintenance-workflow/SKILL.md` |
| Trigger context | Developer asks for health check; says "lint the graph", "clean up wiki", "find stale nodes" |
| Trigger commands | `ikai lint`, "maintenance session", "health check", "stale nodes", "orphan nodes", "backlinks" |
| Exclusion | Not for debugging lint code (use `ingest-pipeline`); not for adding content (use `ikai-ingest-workflow`) |
| Loop | Maintenance loop: `ikai lint` → resolution playbook per issue type → confirm → apply → `ikai render` |
| Core invariant | Agent proposes resolutions; developer confirms each before graph mutation |

**Maintenance resolution playbook**:

| Issue Type | Lint Flag | Agent Action | Mutation (if confirmed) |
|------------|-----------|--------------|-------------------------|
| Stale node | `--stale` | Show node title, confidence, days-since-confirmed, recommended action | `ikai update` body or `ikai remove` |
| Orphan node | `--orphans` | Show node title, suggest candidate edges from content similarity | `ikai add edge` to connect |
| Missing backlink | `--backlinks` | Show node A→B missing B→A, ask developer to confirm bidirectionality | `ikai add edge` reverse direction |
| Transitive redundancy | `--transitive-reduction` | Show A→C edge where A→B and B→C exist; recommend remove A→C | `ikai remove edge` |

**Maintenance loop state machine**:

```
START
  └─► ikai lint [--stale] [--orphans] [--backlinks] [--transitive-reduction]
        └─► For each issue:
              └─► Present issue + recommended action to developer
                    ├─ [confirmed] ─► Apply mutation via CLI command
                    └─ [skipped]  ─► Note skip in session summary
              └─► (after all issues)
                    └─► ikai render
                          └─► Report: issues before vs after, mutations applied
COMPLETE
```

---

## 3. Implementation-Reference Skill Entities (2 existing, description update only)

### 3a. graph-traversal (update)

| Property | Current | After Update |
|----------|---------|--------------|
| Description prefix | "REQUIRED for graph traversal work in ikai" | "Supporting reference skill. REQUIRED when implementing or debugging graph traversal code in `packages/cli/src/graph/`" |
| Exclusion clause | "Excludes graph store mutations (add/update/remove), ingest operations, and lint analysis." | "Excludes operational workflows (use `ikai-ingest-workflow`, `ikai-query-workflow`, or `ikai-maintenance-workflow` for those)." |

### 3b. ingest-pipeline (update)

| Property | Current | After Update |
|----------|---------|--------------|
| Description prefix | "REQUIRED for ikai ingest pipeline work" | "Supporting reference skill. REQUIRED when implementing or debugging ingest pipeline code in `packages/cli/src/ingest/` or lint code in `packages/cli/src/lint/`" |
| Exclusion clause | "Excludes graph traversal algorithms, store mutations unrelated to ingest, and cloud API migrations." | "Excludes operational workflows (use `ikai-ingest-workflow` or `ikai-maintenance-workflow` for those)." |

---

## 4. Schema Section Entity (copilot-instructions.md extension)

### Fields

| Field | Content |
|-------|---------|
| Section heading | `## ikai LLM Wiki` |
| Placement | After `## Recent Changes`, before `<skills>` block |
| Three-layer table | Raw sources → Graph → Wiki; one-row-per-layer with description |
| Three-loop table | Ingest / Query / Maintenance; one-row-per-loop with CLI command and trigger |
| Core invariant | Explicit prohibition on hand-editing `wiki/*.md` |
| Navigation artifact rule | `wiki/index.md` must be read before any query |

### State Transitions

The schema section is auto-generated by the `/speckit.plan` workflow and regenerated
by `/update-agent-context.sh`. It MUST NOT be placed inside the `<!-- MANUAL ADDITIONS START -->` fence (that section is user-owned).

---

## 5. `<skills>` Registry Entry (3 new + 2 updated)

Each entry in the `<skills>` XML block in `copilot-instructions.md`:

```xml
<skill>
<name>{slug}</name>
<description>{discovery text}</description>
<file>.specify/skills/{slug}/SKILL.md</file>
</skill>
```

**Discovery text contract**:
- MUST start with: `REQUIRED for` (workflow skills) or `Supporting reference skill. REQUIRED` (implementation-reference skills)
- MUST contain `Triggers:` followed by keyword list
- MUST contain `Excludes` clause preventing wrong-skill loads
- MAX length: 300 characters (Copilot truncates long descriptions in the context window)
