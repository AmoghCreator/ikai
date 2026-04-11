# Research: Skill.md Authoring Workflow

**Branch**: `002-skill-md-flow` | **Date**: 2026-04-10
**Status**: Complete — all NEEDS CLARIFICATION items resolved

---

## Decision 1: Canonical skill storage location

**Decision**: `.specify/skills/<slug>/SKILL.md`

**Rationale**: Co-locates skills with all other speckit artifacts (templates,
memory, scripts), making the full speckit workflow self-contained under `.specify/`.
Skills are authoritative documentation for AI agents, not VS Code extension assets,
so the `.github/skills/` convention (used by Copilot's built-in skill discovery) is
unsuitable for project-level, speckit-managed skills.

Copilot discovers skills through the explicit `<skills>` XML block in
`copilot-instructions.md` — it reads the `<file>` path element and loads the skill
from any location in the workspace; directory convention is not required. This was
confirmed by inspecting existing skills in context:

```xml
<skill>
  <name>agent-customization</name>
  <description>...</description>
  <file>/home/ascii_heart/.vscode/extensions/.../agent-customization/SKILL.md</file>
</skill>
```

**Alternatives considered**:
- `.github/skills/<name>/SKILL.md` — Copilot directory convention; rejected because
  it mixes speckit tooling with VS Code extension internals and does not support
  non-Copilot agents without duplication.
- `.agents/skills/<name>/SKILL.md` — generic multi-agent convention; rejected because
  the project has already standardised on `.specify/` for all tooling meta.

---

## Decision 2: SKILL.md mandatory sections

**Decision**: Every project skill MUST include:

1. **YAML frontmatter** — `name` (slug) + `description` (quoted; includes USE FOR /
   DO NOT USE FOR trigger guidance)
2. **`# <Domain Name> Skill`** — top-level heading matching the `name` field
3. **`## When This Skill Applies`** — explicit trigger conditions and exclusions
4. **`## Core Knowledge`** — domain-specific instructions, patterns, worked examples
5. **`## Edge Cases`** — boundary conditions and ambiguous scenarios

Optional but strongly recommended: `## Common Pitfalls`.

**Rationale**: Derived from examining two real skills in context: `omarchy/SKILL.md`
and `agent-customization/SKILL.md`. Both share: frontmatter, heading, trigger section,
main knowledge body, edge cases. Common pitfalls appears in `agent-customization` and
adds significant agent guidance value.

**YAML pitfall**: Any `description` value containing a colon MUST be quoted. This is
a silent-failure footgun observed in the agent-customization skill's documentation and
must be enforced by the validation step (FR-010).

---

## Decision 3: `<skills>` block format in copilot-instructions.md

**Decision**: The `<skills>` block uses XML-like syntax consumed by Copilot. Each
skill entry is:

```xml
<skills>
<skill>
<name>graph-traversal</name>
<description>REQUIRED for BFS/DFS/k-hop traversal work. Use when implementing or
debugging graph traversal algorithms (BFS, DFS, k-hop, shortest path). Triggers:
ikai traverse, adjacency, BFS, DFS, path. Excludes non-graph code.</description>
<file>.specify/skills/graph-traversal/SKILL.md</file>
</skill>
</skills>
```

The `<description>` in this block is the *discovery surface* — the text Copilot
matches against to decide whether to load the skill. It must contain specific trigger
keywords and follow the "REQUIRED for X. Use when Y. Triggers: Z" pattern observed in
existing skills.

**Placement**: The `<skills>` block is appended to `copilot-instructions.md` BEFORE
the `<!-- MANUAL ADDITIONS START -->` marker to preserve manual sections.

---

## Decision 4: Multi-agent registration scope for v1

**Decision**: v1 targets Copilot (`copilot-instructions.md` `<skills>` block). The
`update-agent-context.sh` script already handles multi-agent file paths (Claude,
Cursor, Gemini, etc.); a future minor extension can propagate skill entries to other
agent files. For v1, the skill metadata stored in SKILL.md frontmatter is universal —
any agent can read it regardless of how or where it registers it.

**Rationale**: The constitution (Principle III) permits agent-specific configuration to
exist outside the core system. `copilot-instructions.md` is the active agent
instruction file for this project. Blocking v1 on 20-agent support would delay value
without user demand. The canonical `SKILL.md` file is agent-agnostic Markdown readable
by any agent that supports skill discovery.

**Alternatives considered**:
- Register in all 20+ `update-agent-context.sh`-supported agent files at creation
  time — rejected as over-engineering with no current demand.
- Use only the `<file>` path (no `<skills>` block) relying on directory scanning —
  rejected because Copilot requires explicit listing to generate the skill description
  in chat context.

---

## Decision 5: `speckit.skill` as agent-mode workflow vs bash script

**Decision**: Agent-mode workflow defined in `.github/prompts/speckit.skill.prompt.md`.

**Rationale**: Creating a `SKILL.md` requires AI reasoning: deriving meaningful trigger
keywords, drafting domain-specific knowledge prose, generating worked examples, and
identifying edge cases. A bash script cannot produce this content. The prompt mode
definition follows the exact same pattern as the existing speckit commands
(`speckit.specify`, `speckit.plan`, `speckit.tasks`) — an LLM in agent mode reads the
prompt, interviews the user, and uses file tools to create the output.

---

## Decision 6: Skill template structure and variable substitution

**Decision**: `.specify/templates/skill-template.md` uses `[PLACEHOLDER]` markers
(consistent with all other speckit templates in this project) — no custom templating
engine, no variable syntax. The `speckit.skill` agent-mode workflow reads the template,
substitutes placeholders using file tools and AI generation, then writes the final
file at `.specify/skills/<slug>/SKILL.md`.

**Rationale**: Consistency with `spec-template.md`, `plan-template.md`, and
`tasks-template.md` which all use `[PLACEHOLDER]` literals and are filled by agent
reasoning, not a compile step.

---

## All NEEDS CLARIFICATION items: Resolved

| Item | Resolution |
|------|------------|
| Skill storage location | `.specify/skills/<slug>/SKILL.md` (Decision 1) |
| SKILL.md mandatory sections | 5 required sections (Decision 2) |
| `<skills>` block format | XML-like block in `copilot-instructions.md` (Decision 3) |
| Multi-agent scope | Copilot primary in v1; multi-agent via future extension (Decision 4) |
| Workflow type | Agent-mode prompt, not bash script (Decision 5) |
| Template variable syntax | `[PLACEHOLDER]` markers, consistent with project (Decision 6) |

---

# Addendum: LLM Wiki Workflow Decisions

*Scope pivot from speckit.skill authoring to ikai operational workflow skills — 2026-04-10*

---

## Decision 7: Three-loop operational model for workflow skills

**Decision**: The three workflow skills map exactly onto the three operational loops
defined in the constitution (Development Workflow § The Operating Loop): Ingest,
Query, and Maintenance. Each skill teaches the agent how to execute one loop
end-to-end using only `ikai` CLI commands.

The loops are independent — the agent can run any one in a single conversation
turn. The natural dependency order (ingest → query → maintenance) is a
recommendation, not a constraint enforced by the skills.

**Rationale**: The constitution already names the four-phase operating loop
(Ingest, Query, Lint, Sync). Sync is federation-specific and not documented as
a workflow skill because it is not a developer-facing daily operation in v1.
Aligning skills 1:1 with constitution loops ensures the schema and skills teach
the same mental model.

**Alternatives considered**:
- One combined "ikai workflow" skill covering all loops — rejected because it
  would produce a skill too large for Copilot to retrieve efficiently, and
  different triggers apply to different loops.
- Four skills including Sync — rejected because federation sync is a v2-scope
  operation with limited current test coverage.

---

## Decision 8: Schema section structure and placement in copilot-instructions.md

**Decision**: Add an `## ikai LLM Wiki` section to `copilot-instructions.md`
between the existing `## Recent Changes` block and the `<skills>` block. The
section contains:

1. **Three-layer architecture** (one sentence each): raw sources (immutable
   inputs) → graph (canonical store, cloud-primary) → wiki (rendered
   projections at `~/.ikai-data/wiki/` — never hand-edited)
2. **Three operational loops** (name + one-sentence description each): Ingest,
   Query, Maintenance
3. **Core invariant** (explicit): "Wiki pages are rendered artifacts. The agent
   MUST NOT edit `wiki/index.md`, `wiki/log.md`, or any `wiki/*.md` directly.
   Use `ikai render` to regenerate them from graph state."
4. **Navigation artifacts** (explicit): "Before answering any question from
   the graph, read `wiki/index.md` to orient. After a session, consult
   `wiki/log.md` for recency context."

The section intentionally does not reproduce constitution content verbatim —
it is an operational reference for the active agent session, not a governance
document.

**Rationale**: FR-007 requires this schema extension. Placing it before the
`<skills>` block ensures the agent reads the architecture conventions before
loading any workflow skill. The `<!-- MANUAL ADDITIONS START -->` marker is
preserved and the schema section is added above the `<skills>` block.

**Alternatives considered**:
- Append after `<!-- MANUAL ADDITIONS END -->` — rejected because manual
  additions are user-owned; auto-generated schema sections must stay above the
  marker to prevent accidental overwrites.
- Inline schema into each workflow skill — rejected because duplicating it
  three times creates drift risk; one authoritative schema section is better.

---

## Decision 9: wiki/index.md as mandatory first read in query loop

**Decision**: The query workflow skill MUST include an explicit "Before you
begin" step: read `wiki/index.md` first to identify which wiki pages cover the
topic at hand, before running any `ikai traverse` operation.

This is not optional — FR-010 makes it a hard requirement. The skill encodes
it as Step 1 of the query loop with a concrete rationale: `wiki/index.md`
contains the content catalog generated by `ikai render`, which maps subjects to
wiki page paths and node IDs. Without reading it first, the agent may traverse
irrelevant subgraphs or miss the correct starting node.

`wiki/log.md` is referenced in the ingest loop (post-render summary step) and
as "recency context" in the schema section — not as mandatory first-read in
query.

**Rationale**: The constitution (Principle I) states `index.md` and `log.md`
are "derived artifacts maintained by the CLI render module" and are the primary
navigation surface. Encoding `wiki/index.md` as mandatory first read in the
query skill directly operationalises this principle for agent behavior.

---

## Decision 10: Repositioning existing skills as supporting reference

**Decision**: The `<description>` text in both the `<skills>` block and the
SKILL.md YAML frontmatter for `graph-traversal` and `ingest-pipeline` will be
updated to:

1. Prepend "**Supporting reference skill**" to the description
2. Change trigger from "REQUIRED for X work" to "REQUIRED when implementing or
   debugging X code in `packages/cli/src/`"
3. Add an explicit exclusion: "Do not use this skill for operational workflows
   (use `ikai-ingest-workflow`, `ikai-query-workflow`, or
   `ikai-maintenance-workflow` instead)"

The SKILL.md file bodies are NOT changed — only the `description` field in YAML
frontmatter and the `<description>` in the `<skills>` block.

**Rationale**: FR-009 requires repositioning. Without the distinction, Copilot
may load `ingest-pipeline` when asked "how do I ingest a file?" (which should
load `ikai-ingest-workflow`). The trigger differentiation prevents cross-loading.
The `packages/cli/src/` anchor makes the trigger condition unambiguous.

---

## All LLM Wiki Workflow NEEDS CLARIFICATION items: Resolved

| Item | Resolution |
|------|------------|
| Three-loop model | Ingest, Query, Maintenance — maps to constitution operating loop (Decision 7) |
| Schema section structure | `## ikai LLM Wiki` section before `<skills>` block; 4 content items (Decision 8) |
| wiki/index.md as first-read | Mandatory Step 1 in query workflow skill only (Decision 9) |
| Existing skill reposition | Description update only — no body changes; exclusion clause added (Decision 10) |
