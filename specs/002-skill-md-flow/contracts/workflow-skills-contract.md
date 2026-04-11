# Contract: ikai Workflow Skills

**Branch**: `002-skill-md-flow` | **Date**: 2026-04-10
**Status**: Complete

This contract defines the mandatory content structure each of the three ikai
operational workflow skills MUST satisfy. It supplements the generic SKILL.md
structure contract (in `tests/contract/skill-template-structure.test.ts`) with
ikai-specific operational requirements.

---

## 1. Common Contract (all three workflow skills)

Every workflow skill MUST:

| # | Requirement | Verification |
|---|-------------|-------------|
| W-001 | Contain `## When This Skill Applies` section with an explicit `Triggers:` list | grep `Triggers:` |
| W-002 | Contain `## When This Skill Applies` section with an explicit exclusion clause (`Do not use this skill for`) | grep `Do not use this skill for` |
| W-003 | Reference at least one named `ikai` CLI command by its exact invocation form (`ikai <subcommand>`) | grep `ikai ` |
| W-004 | Contain the core invariant verbatim: `wiki pages are rendered artifacts` or `never hand-edit` any `wiki/*.md` | content check |
| W-005 | Contain `## Core Knowledge` section with a numbered step list for the loop | grep `## Core Knowledge` |
| W-006 | Contain `## Edge Cases` section | grep `## Edge Cases` |
| W-007 | YAML frontmatter `description` value MUST be quoted (no bare colons) | frontmatter parse check |
| W-008 | `description` value MUST contain `Triggers:` and `Excludes` | frontmatter parse check |

---

## 2. ikai-ingest-workflow Contract

In addition to the common contract, the ingest workflow skill MUST:

| # | Requirement | Notes |
|---|-------------|-------|
| I-001 | Reference `ikai ingest <file>` as the first CLI step | The entry point of the ingest loop |
| I-002 | Include a dedup-handling sub-section that instructs the agent to present candidates and **wait** for developer decision before proceeding | FR-002 |
| I-003 | Reference `ikai render` as the post-ingest step | FR-001 |
| I-004 | Reference `wiki/log.md` as the post-render confirmation artifact | FR-001 |
| I-005 | Include "source too large" edge case (split ingest for files producing >20 nodes) | Spec Edge Cases |
| I-006 | Include "new namespace / first ingest" edge case explaining orphan lint skip | Spec Edge Cases |
| I-007 | Include "contradiction on ingest" edge case — agent must flag, not silently overwrite | Spec Edge Cases |

---

## 3. ikai-query-workflow Contract

In addition to the common contract, the query workflow skill MUST:

| # | Requirement | Notes |
|---|-------------|-------|
| Q-001 | List "Read `wiki/index.md`" as **Step 1** of the query loop | FR-010 — mandatory first read |
| Q-002 | Reference `ikai traverse` by name with at least one flag example (`--bfs`, `--dfs`, or `--depth`) | FR-003 |
| Q-003 | Require every factual claim to cite a node by ID or title + namespace | FR-004 |
| Q-004 | Include the "file answer back" path: `ikai add node --type synthesis` followed by `ikai render` | FR-003 |
| Q-005 | Include "no relevant nodes" edge case — agent says so clearly, offers to ingest | Spec Edge Cases |
| Q-006 | Include a worked example of a multi-hop query (at least 2 nodes) | SC-002 verification aid |

---

## 4. ikai-maintenance-workflow Contract

In addition to the common contract, the maintenance workflow skill MUST:

| # | Requirement | Notes |
|---|-------------|-------|
| M-001 | Reference `ikai lint` as the entry point with one or more flags (`--stale`, `--orphans`, `--backlinks`, `--transitive-reduction`) | FR-005 |
| M-002 | Include a resolution playbook table covering all four lint issue types: stale, orphan, backlink, transitive-redundancy | FR-005 |
| M-003 | Require developer confirmation before each graph mutation | FR-006 |
| M-004 | Reference `ikai render` as the post-resolution step | FR-005 |
| M-005 | Include "all nodes are orphans (new namespace)" edge case — skip orphan lint below 5 nodes | Spec Edge Cases |
| M-006 | End the loop by comparing lint issue count before vs after — report improvement | SC-003 |

---

## 5. Schema Section Contract (copilot-instructions.md)

The `## ikai LLM Wiki` schema section MUST:

| # | Requirement |
|---|-------------|
| S-001 | Describe the three-layer architecture (raw sources, graph, wiki) |
| S-002 | Name the three operational loops (Ingest, Query, Maintenance) with one-sentence descriptions |
| S-003 | State the core invariant explicitly: wiki pages are rendered artifacts, never hand-edited |
| S-004 | Reference `wiki/index.md` as the first-read before any query |
| S-005 | Reference `wiki/log.md` as the recency/session-history artifact |
| S-006 | Be placed BEFORE the `<skills>` block and BEFORE `<!-- MANUAL ADDITIONS START -->` |

---

## 6. `<skills>` Registry Contract

Each `<skills>` entry for the three new workflow skills MUST:

| # | Requirement |
|---|-------------|
| R-001 | Start with `REQUIRED for` |
| R-002 | Include `Triggers:` keyword list with at least 3 trigger words |
| R-003 | Include an `Excludes` clause naming at least one excluded scenario |
| R-004 | Point to the correct `.specify/skills/<slug>/SKILL.md` path |
| R-005 | Be ≤300 characters in the `<description>` value |
