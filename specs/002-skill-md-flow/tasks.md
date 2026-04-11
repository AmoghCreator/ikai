# Tasks: ikai LLM Wiki Workflow

**Input**: Design documents from `/specs/002-skill-md-flow/`
**Prerequisites**: plan.md ✅, spec.md ✅, research.md ✅, data-model.md ✅, contracts/workflow-skills-contract.md ✅, quickstart.md ✅
**Tests**: Not explicitly requested in spec — no test tasks generated.

**Organization**: Tasks grouped by user story. No compiled TypeScript — all deliverables are Markdown documentation files consumed by AI agents.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Parallelizable (different files, no shared dependency)
- **[Story]**: User story label (US1, US2, US3)
- No compiled code added — all deliverables are Markdown/config files

---

## Phase 1: Setup

**Purpose**: Ensure the SKILL.md template exists and the `.specify/skills/` registry is ready to receive new entries.

- [X] T001 Verify `.specify/templates/skill-template.md` contains all 5 mandatory sections (YAML frontmatter, H1, `## When This Skill Applies`, `## Core Knowledge`, `## Edge Cases`); fix any missing section in `.specify/templates/skill-template.md`

**Checkpoint**: Template structure confirmed — workflow skill authoring can begin.

---

## Phase 2: Foundational — Schema Extension (Blocking All User Stories)

**Purpose**: Extend `copilot-instructions.md` with the ikai LLM Wiki schema section. All three workflow skills reference this schema — it must land first so any agent session can orient against the same mental model.

**⚠️ CRITICAL**: This phase must complete before user story phases begin — the schema section is referenced in all three workflow skills.

- [X] T002 Add `## ikai LLM Wiki` section to `.github/copilot-instructions.md` between `## Recent Changes` and the `<skills>` block; section must contain: three-layer architecture table (raw sources → graph → wiki), three-loop table (Ingest / Query / Maintenance with CLI command + trigger), explicit wiki-page invariant ("wiki pages are rendered artifacts — never hand-edited; use `ikai render`"), and navigation artifact rule ("`wiki/index.md` MUST be read before answering any query from the graph")

**Checkpoint**: Schema section live in `copilot-instructions.md` — any fresh Copilot session can orient without prior context. User story phases can begin.

---

## Phase 3: User Story 1 — Agent Runs an Ingest Session (Priority: P1) 🎯 MVP

**Goal**: An agent loaded with `ikai-ingest-workflow` can execute a complete ingest session (source → dedup review → render → log) in a single conversation turn without asking for procedural guidance.

**Independent Test**: Drop a markdown article into the project and ask the agent to ingest it. The agent runs `ikai ingest <file>`, handles any dedup prompts, runs `ikai render`, reads `wiki/log.md`, and reports what was added or updated. Testable with a single source file on a fresh namespace; skill is loadable independently of US2 and US3.

- [X] T003 [US1] Create `.specify/skills/ikai-ingest-workflow/SKILL.md` with YAML frontmatter (`name: ikai-ingest-workflow`, quoted description starting with "REQUIRED for", including "Triggers: ikai ingest, ingest session, add source, process article, add to wiki" and "Excludes query and maintenance operations"), H1 heading, `## When This Skill Applies` (triggers + exclusion clause), `## Core Knowledge` (numbered loop: `ikai ingest <file>` → dedup handling → `ikai render` → read `wiki/log.md` → summary; include dedup sub-section: present candidates, wait for developer decision — merge/skip/new), `## Edge Cases` (source too large: split at >20 nodes; new namespace first ingest: skip orphan lint below 5 nodes; contradiction on ingest: flag explicitly, do not silently overwrite), `## Common Pitfalls`
- [X] T004 [P] [US1] Add `<skill>` entry for `ikai-ingest-workflow` to the `<skills>` block in `.github/copilot-instructions.md`; description ≤300 chars, starts with "REQUIRED for", includes "Triggers:", includes "Excludes" clause, file path `.specify/skills/ikai-ingest-workflow/SKILL.md`

**Checkpoint**: US1 independently testable — agent runs the full ingest loop from a single developer prompt, without procedural guidance.

---

## Phase 4: User Story 2 — Agent Answers a Question Using the Wiki (Priority: P2)

**Goal**: An agent loaded with `ikai-query-workflow` reads `wiki/index.md` first (mandatory), traverses with `ikai traverse`, synthesises a cited answer (every factual claim backed by a node citation), and optionally files the answer back as a synthesis node.

**Independent Test**: Ask the agent a question requiring two or more existing nodes. The agent reads `wiki/index.md`, traverses the relevant subgraph, returns a cited answer, and optionally creates a synthesis node. Testable against any two-node namespace; independent of US1 and US3.

- [X] T005 [US2] Create `.specify/skills/ikai-query-workflow/SKILL.md` with YAML frontmatter (`name: ikai-query-workflow`, quoted description starting with "REQUIRED for", including "Triggers: ikai traverse, query wiki, what do I know about, search my wiki, find connections" and "Excludes ingest and maintenance operations"), H1 heading, `## When This Skill Applies` (triggers + exclusion clause), `## Core Knowledge` (Step 1 mandatory: read `wiki/index.md` to identify relevant pages + node IDs; Step 2: `ikai traverse --from <node-id>` with flag examples; Step 3: synthesise cited answer — every claim cites node title + namespace, no uncited assertions; Step 4 optional: `ikai add node --type synthesis ...` → `ikai render`; include worked multi-hop example connecting at least 2 nodes), `## Edge Cases` (no relevant nodes: say so clearly, offer to ingest; contradictory nodes: surface both, do not arbitrate), `## Common Pitfalls`
- [X] T006 [P] [US2] Add `<skill>` entry for `ikai-query-workflow` to the `<skills>` block in `.github/copilot-instructions.md`; description ≤300 chars, starts with "REQUIRED for", includes "Triggers:", includes "Excludes" clause, file path `.specify/skills/ikai-query-workflow/SKILL.md`

**Checkpoint**: US2 independently testable — agent answers graph questions with citations and always reads `wiki/index.md` before traversing.

---

## Phase 5: User Story 3 — Agent Runs a Maintenance Session (Priority: P3)

**Goal**: An agent loaded with `ikai-maintenance-workflow` runs `ikai lint`, presents each issue with a recommended resolution, waits for developer confirmation per mutation, applies confirmed resolutions via CLI, re-renders, and reports before/after lint count.

**Independent Test**: Given a namespace with at least one stale node, one orphan, and one missing backlink, ask the agent to lint and fix. The agent runs `ikai lint`, presents issues + recommendations, applies confirmed choices, and shows improvement. Testable against any namespace with more than ~5 nodes; independent of US1 and US2.

- [X] T007 [US3] Create `.specify/skills/ikai-maintenance-workflow/SKILL.md` with YAML frontmatter (`name: ikai-maintenance-workflow`, quoted description starting with "REQUIRED for", including "Triggers: ikai lint, maintenance session, health check, stale nodes, orphan nodes, backlinks, clean up wiki" and "Excludes ingest and query operations"), H1 heading, `## When This Skill Applies` (triggers + exclusion clause), `## Core Knowledge` (Step 1: `ikai lint --stale --orphans --backlinks --transitive-reduction`; Step 2: resolution playbook table — stale→confirm/update/remove, orphan→connect via `ikai add edge`, backlink→add reverse edge, transitive-redundancy→remove edge; Step 3: developer confirms each mutation before CLI fires; Step 4: `ikai render`; Step 5: re-run lint and report before vs after count), `## Edge Cases` (all nodes orphans/new namespace: skip orphan lint below 5 nodes; no issues found: report clean, skip render), `## Common Pitfalls`
- [X] T008 [P] [US3] Add `<skill>` entry for `ikai-maintenance-workflow` to the `<skills>` block in `.github/copilot-instructions.md`; description ≤300 chars, starts with "REQUIRED for", includes "Triggers:", includes "Excludes" clause, file path `.specify/skills/ikai-maintenance-workflow/SKILL.md`

**Checkpoint**: US3 independently testable — agent runs a full maintenance session, confirms each mutation with the developer, and reports lint count improvement.

---

## Phase 6: Polish — Reposition Implementation-Reference Skills

**Purpose**: Update `graph-traversal` and `ingest-pipeline` skill descriptions so Copilot does not load them for workflow-level questions. Body content is NOT changed — description text only (YAML frontmatter + `<skills>` block entry).

- [X] T009 [P] Update `description` field in YAML frontmatter of `.specify/skills/graph-traversal/SKILL.md`: prepend "Supporting reference skill." and narrow trigger scope to "when implementing or debugging graph traversal code in `packages/cli/src/graph/`"; replace exclusion clause with "Do not use this skill for operational ikai workflows — use `ikai-ingest-workflow`, `ikai-query-workflow`, or `ikai-maintenance-workflow` instead"
- [X] T010 [P] Update `description` field in YAML frontmatter of `.specify/skills/ingest-pipeline/SKILL.md`: prepend "Supporting reference skill." and narrow trigger scope to "when implementing or debugging ingest pipeline code in `packages/cli/src/ingest/` or lint code in `packages/cli/src/lint/`"; replace exclusion clause with "Do not use this skill for operational ikai workflows — use `ikai-ingest-workflow` or `ikai-maintenance-workflow` instead"
- [X] T011 Update `<description>` text of both `graph-traversal` and `ingest-pipeline` entries in the `<skills>` block in `.github/copilot-instructions.md` to match updated YAML frontmatter from T009 and T010 (≤300 chars each, "Supporting reference skill." prefix); depends on T009 + T010
- [X] T012 [P] Update `specs/002-skill-md-flow/checklists/requirements.md` with verification status for all SC-001–SC-005 success criteria

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)**: No dependencies — start immediately
- **Phase 2 (Foundational — Schema)**: Depends on Phase 1 — blocks all user story phases
- **Phase 3 (US1)**: Depends on Phase 2; independent of Phases 4–5
- **Phase 4 (US2)**: Depends on Phase 2; independent of Phases 3, 5 — can run in parallel with Phase 3
- **Phase 5 (US3)**: Depends on Phase 2; independent of Phases 3, 4 — can run in parallel
- **Phase 6 (Polish)**: Depends on Phases 3–5 complete (all new `<skills>` entries must be in place before existing entries are repositioned)

### User Story Dependencies

- **US1**: No dependency on US2 or US3
- **US2**: No dependency on US1 or US3
- **US3**: No dependency on US1 or US2

### Within Each User Story Phase

- SKILL.md file (T003/T005/T007) before registry entry (T004/T006/T008) — confirm file path before registering
- T004, T006, T008 each edit `.github/copilot-instructions.md` — serialize them, do not run simultaneously

### Parallel Opportunities

```
Phase 2 complete
    │
    ├── T003 (US1 SKILL.md) → T004 (US1 registry)
    ├── T005 (US2 SKILL.md) → T006 (US2 registry)   ← parallel with US1
    └── T007 (US3 SKILL.md) → T008 (US3 registry)   ← parallel with US1+US2

All three complete
    │
    ├── T009 (graph-traversal description)    ← parallel
    ├── T010 (ingest-pipeline description)    ← parallel
    └── (after T009+T010) → T011 (update <skills> entries)
                                 └── T012 (checklist update)   ← parallel with T011
```

---

## Implementation Strategy

**Suggested MVP scope**: Phases 1–3 (US1 only). Ingest is the growth mechanism — without it the knowledge base cannot be built and US2/US3 have nothing to query or maintain. Delivering US1 first provides a working end-to-end demo.

**Suggested full scope**: All 6 phases in order. Each user story phase is independently shippable and can be reviewed before the next begins.

**Key constraint across all tasks**: No wiki page (`wiki/index.md`, `wiki/log.md`, `wiki/*.md`) is ever hand-edited — every workflow SKILL.md must reinforce this invariant explicitly.

---

## Summary

| Metric | Value |
|--------|-------|
| Total tasks | 12 |
| Phase 1 (Setup) | 1 |
| Phase 2 (Foundational) | 1 |
| Phase 3 (US1 — Ingest) | 2 |
| Phase 4 (US2 — Query) | 2 |
| Phase 5 (US3 — Maintenance) | 2 |
| Phase 6 (Polish) | 4 |
| Parallelizable tasks | T004, T005, T006, T007, T008, T009, T010, T012 |
| MVP scope | Phases 1–3 (4 tasks) |
| New npm packages | 0 |
| New compiled code | 0 |
