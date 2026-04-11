# Implementation Plan: ikai LLM Wiki Workflow

**Branch**: `002-skill-md-flow` | **Date**: 2026-04-10 | **Spec**: [spec.md](spec.md)
**Input**: Feature specification from `/specs/002-skill-md-flow/spec.md`

## Summary

Create three operational workflow skills (`ikai-ingest-workflow`, `ikai-query-workflow`, `ikai-maintenance-workflow`) under `.specify/skills/`, extend `copilot-instructions.md` with an ikai LLM Wiki schema section documenting the three-layer architecture and three loops, and reposition existing implementation-reference skills (`graph-traversal`, `ingest-pipeline`) as supporting reference. No new compiled TypeScript code — all deliverables are Markdown documentation files consumed by AI agents via the `<skills>` registry.

The update path (v1) is patch-only: slug, YAML frontmatter, and `<skills>` registry entries for existing skills are preserved; only description text is updated to reposition them as supporting reference rather than primary entry points.

## Technical Context

**Language/Version**: Markdown (static documentation files) — no compiled TypeScript for this feature  
**Primary Dependencies**: None — SKILL.md files are static Markdown discovered by Copilot via `<skills>` XML registry  
**Storage**: Git-tracked files at `.specify/skills/<slug>/SKILL.md` and `.github/copilot-instructions.md`  
**Testing**: `tests/contract/skill-template-structure.test.ts` (existing 8-assertion contract test; validates the SKILL.md template structure)  
**Target Platform**: VS Code Copilot Chat (primary); any agent that reads YAML frontmatter from `.specify/skills/` (secondary)  
**Project Type**: Documentation / agent-configuration  
**Performance Goals**: N/A  
**Constraints**: SKILL.md must follow 5-section structure (YAML frontmatter + 4 headings per research Decision 2); schema section must not duplicate constitution content verbatim; wiki pages are rendered artifacts (never hand-edited) — this invariant must appear in all three workflow skills  
**Scale/Scope**: 3 new SKILL.md files (~200–400 lines each) + 1 schema section extension (~50 lines) + 2 skill description updates (~20 lines each) + 3 `<skills>` registry entries

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Check | Status |
|-----------|-------|--------|
| I. Graph Is Source of Truth | Workflow skills explicitly teach `ikai render` as the only path to update wiki pages; no direct wiki file edits are instructed or implied | ✅ PASS |
| II. CLI Is the Application | All three workflow skills mandate operations go through named `ikai` CLI commands (`ikai ingest`, `ikai render`, `ikai traverse`, `ikai lint`, `ikai add`); no direct DB or file-store access is taught | ✅ PASS |
| III. Agent-Agnostic via MCP | SKILL.md files are agent-agnostic Markdown readable by any agent; Copilot-specific registration stays in `copilot-instructions.md` which is explicitly permitted outside the core system per constitution Principle III | ✅ PASS |
| IV. Namespace Authority | Ingest workflow skill teaches namespace mount check before writing; no authority bypass taught | ✅ PASS |
| V. Scripts Are Automation Helpers | Skills reference `scripts/bash/ingest-pipeline.sh` as convenience wrapper for multi-step ingest; they do not position scripts as ground truth | ✅ PASS |
| VII. Lives Outside Codebases | `wiki/index.md` and `wiki/log.md` are outputs of `ikai render` residing outside any codebase; SKILL.md files are project meta in `.specify/` — not graph data | ✅ PASS |

**Gate result: PASS** — no violations. Proceed to Phase 0.

**Post-design re-check**: PASS — data-model.md and contracts reinforce CLI-as-backbone and render-only wiki rule; no new violations introduced.

## Project Structure

### Documentation (this feature)

```text
specs/002-skill-md-flow/
├── plan.md                           # This file (/speckit.plan output)
├── research.md                       # Phase 0 — LLM Wiki decisions appended (Decisions 7–10)
├── data-model.md                     # Phase 1 — skill entity model
├── quickstart.md                     # Phase 1 — agent usage guide for wiki workflow
├── contracts/
│   └── workflow-skills-contract.md   # Phase 1 — content contract for 3 workflow skills
└── tasks.md                          # Phase 2 output (/speckit.tasks — NOT created by /speckit.plan)
```

### Deliverables (repository root)

```text
.specify/skills/
├── ikai-ingest-workflow/
│   └── SKILL.md                      # NEW — ingest loop: ikai ingest → dedup → render → log
├── ikai-query-workflow/
│   └── SKILL.md                      # NEW — query loop: wiki/index.md → traverse → cite → add
├── ikai-maintenance-workflow/
│   └── SKILL.md                      # NEW — maintenance loop: lint → playbook → re-render
├── graph-traversal/
│   └── SKILL.md                      # UPDATE description only — reposition as supporting reference
└── ingest-pipeline/
    └── SKILL.md                      # UPDATE description only — reposition as supporting reference

.github/
└── copilot-instructions.md           # UPDATE — add LLM Wiki schema section + 3 new <skills> entries
```

**Structure Decision**: No compiled code is produced by this feature. All output is static Markdown consumed by AI agents. The `.specify/skills/` directory (established in the prior implementation T001) is the canonical home for project workflow skills. Agent context registration lives in `.github/copilot-instructions.md` per research Decision 3.

## Complexity Tracking

N/A — No constitution violations to justify.
