# Implementation Plan: Federated Knowledge Graph for AI Agents (IKAI)

**Branch**: `001-federated-knowledge-graph` | **Date**: 2026-04-09 | **Spec**: [spec.md](spec.md)
**Input**: Feature specification from `/specs/001-federated-knowledge-graph/spec.md`

## Summary

IKAI is a federated, agent-agnostic knowledge graph where every node is an indivisible unit of truth. The `ikai` CLI is the backbone of the entire system — it owns all data logic: graph CRUD, traversal algorithms, ingest processing, namespace authority enforcement, lint analysis, federation sync, wiki rendering, and auth. The MCP server is a thin adapter that translates agent JSON-RPC tool calls into CLI invocations. The VS Code extension is a view-only layer for graph visualization and drag-to-chat-context. Bash/PowerShell scripts are multi-step automation helpers that chain CLI commands for agent workflows. Backed by a cloud-primary store (Supabase PostgreSQL + Auth + RLS) with local DuckDB projection caches.

## Technical Context

**Language/Version**: TypeScript 5.x (Node.js 20 LTS)
**Primary Dependencies**: `@supabase/supabase-js`, `@duckdb/node-api`, `@modelcontextprotocol/sdk` v1.x, VS Code Extension API, `force-graph` (webview), Supabase Auth (GitHub/Google OAuth)
**Storage**: Supabase (managed PostgreSQL + Row-Level Security) as cloud canonical store + DuckDB (`@duckdb/node-api`) for local projection cache at `~/.ikai-data/`
**Testing**: Vitest (unit + integration), VS Code Extension Test Runner (webview), contract tests for MCP tool schemas and CLI `--json` output
**Target Platform**: CLI on Linux/macOS/Windows, VS Code extension (primary visual surface), cloud API via Supabase
**Project Type**: Monorepo — CLI (primary application) + MCP adapter + VS Code view extension + cloud API
**Performance Goals**: Graph traversal queries < 3s for 10k nodes; ingest round-trip within a single agent conversation turn; webview renders up to 1k visible nodes at 30fps
**Constraints**: Read-only when cloud store unreachable; all writes require active cloud connectivity and OAuth; namespace authority enforced at both CLI and Supabase RLS layer
**Scale/Scope**: Individual knowledge workers and small teams; graphs up to 10k nodes in v1; up to 100 namespaces per user

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | Pre-Design | Post-Design | Notes |
|---|-----------|-----------|-------------|-------|
| I | Graph Is Source of Truth | ✅ PASS | ✅ PASS | Cloud store (Supabase) is canonical. Local DuckDB is projection cache. Wiki rendered from graph, never edited. |
| II | CLI Is the Application | ✅ PASS | ✅ PASS | All logic in `packages/cli/` sub-modules. MCP server spawns CLI subprocess. VS Code extension reads CLI `--json` output. |
| III | Agent-Agnostic via MCP | ✅ PASS | ✅ PASS | MCP SDK exposes all CLI commands as JSON-RPC tools. `--json` flag makes all output parseable. No per-agent customization. |
| IV | Namespace Authority | ✅ PASS | ✅ PASS | CLI intercepts writes to unowned namespaces → proposal nodes. Supabase RLS enforces server-side as security guarantee. |
| V | Scripts Are Automation Helpers | ✅ PASS | ✅ PASS | `scripts/bash/` and `scripts/powershell/` only call `ikai` CLI commands. No direct store access. |
| VI | Federated by Design | ✅ PASS | ✅ PASS | Publish/subscribe/sync/propose in CLI. Federation uses Supabase RLS + registry table. Graph diff is core merge primitive. |
| VII | Lives Outside Codebases | ✅ PASS | ✅ PASS | Cloud store is canonical. `.ikai-context.yaml` is mounting instruction only. `~/.ikai-data/` is local cache only. |
| VIII | Cloud-Primary, Local-Projected | ✅ PASS | ✅ PASS | Supabase = source of truth. DuckDB = mounted-namespace cache. Writes go to cloud first. Read-only when offline. |
| IX | OAuth Identity | ✅ PASS | ✅ PASS | Supabase Auth handles GitHub/Google OAuth. JWT `preferred_username` → namespace root `@username`. Server-side RLS. |
| X | Visual Graph Explorer | ✅ PASS | ✅ PASS | VS Code webview with `force-graph`, pan/zoom/filter, node detail inspector, Language Model Tool API for chat attachment. |

**Gate result: PASS** — All 10 principles satisfied. No violations.

## Project Structure

### Documentation (this feature)

```text
specs/001-federated-knowledge-graph/
├── plan.md                          # This file
├── research.md                      # Phase 0: technology decisions
├── data-model.md                    # Phase 1: entity schema, relationships, RLS
├── quickstart.md                    # Phase 1: dev setup guide
├── contracts/
│   ├── cli-contract.md              # CLI command reference + --json output shapes
│   ├── mcp-contract.md              # MCP JSON-RPC tool definitions
│   └── vscode-extension-contract.md # VS Code commands, webview protocol, LM tools
└── tasks.md                         # Phase 2 output (/speckit.tasks — not yet created)
```

### Source Code (repository root)

```text
packages/
├── cli/                     # PRIMARY PACKAGE — ikai CLI, owns all application logic
│   ├── src/
│   │   ├── commands/        # CLI entry points: ingest, add, update, remove, traverse,
│   │   │                    #   parents, children, tree, hubs, context, explain,
│   │   │                    #   lint, render, publish, subscribe, sync, propose, auth
│   │   ├── graph/           # Graph engine: BFS, DFS, k-hop, shortest-path,
│   │   │                    #   topological-sort, transitive-reduction
│   │   ├── analysis/        # PageRank, degree centrality, betweenness centrality,
│   │   │                    #   Louvain community detection, SCC, articulation points,
│   │   │                    #   cycle detection, link prediction, graph diff
│   │   ├── ingest/          # Ingest pipeline: entity extraction, graph diff,
│   │   │                    #   dedup (title pre-filter + LLM merge decision)
│   │   ├── lint/            # Lint engine: orphans, cycles, stale claims,
│   │   │                    #   missing backlinks, contradiction detection
│   │   ├── federation/      # Publish, subscribe, sync, authority-aware merge,
│   │   │                    #   proposal lifecycle management
│   │   ├── store/           # Supabase client (cloud canonical) +
│   │   │                    #   DuckDB client (local projection cache)
│   │   ├── auth/            # OAuth flow, JWT handling, namespace authority
│   │   │                    #   enforcement, proposal interception
│   │   ├── render/          # Wiki page generation from graph nodes; index.md,
│   │   │                    #   log.md maintenance
│   │   └── output/          # --json formatter + human-readable formatter
│   └── tests/
│
├── mcp-server/              # Thin adapter only — spawns CLI subprocess, maps
│   │                        #   JSON-RPC tool calls to CLI commands, parses --json
│   ├── src/
│   │   └── tools/           # One tool per CLI command (1:1 mapping)
│   │                        #   (HTTP transport is out of scope for v1; stdio only)
│   └── tests/
│
├── vscode-extension/        # View only — no graph logic
│   ├── src/
│   │   ├── extension/       # Activation, commands, Language Model Tools,
│   │   │                    #   @ikai Chat Participant, CLI subprocess runner
│   │   └── webview/         # force-graph panel: renders CLI --json output,
│   │                        #   postMessage protocol to extension host
│   └── tests/
│
└── cloud-api/               # Supabase project — schema and server-side logic only
    ├── migrations/          # PostgreSQL: nodes, edges, namespace_grants,
    │                        #   operation_log, raw_sources, subscriptions tables
    ├── functions/           # Supabase Edge Functions: auth hooks, sync webhooks
    └── tests/

scripts/
├── bash/                    # Multi-step automation helpers (Linux/macOS)
│   ├── ingest-pipeline.sh   # ikai ingest + ikai lint + ikai render in sequence
│   ├── sync-and-review.sh   # ikai sync + surface proposals
│   └── health-check.sh      # ikai lint --suggest + formatted report
└── powershell/              # Same helpers for Windows
    ├── ingest-pipeline.ps1
    ├── sync-and-review.ps1
    └── health-check.ps1

tests/
├── contract/                # CLI --json output shape contracts; MCP schema validation
├── integration/             # End-to-end: CLI ↔ Supabase ↔ local DuckDB
└── fixtures/                # Sample graphs, raw sources, expected traversal outputs
```

**Structure Decision**: Monorepo with 4 packages. `packages/cli/` is the primary package containing all IKAI application logic across 8 sub-modules. `packages/mcp-server/` is a thin subprocess adapter with zero graph logic — each MCP tool spawns `ikai <command> --json` and parses stdout. `packages/vscode-extension/` is view-only — it calls the CLI for data and renders it. `packages/cloud-api/` contains only Supabase schema definitions and Edge Functions. `scripts/` contains automation helpers that exclusively chain CLI commands.

## Complexity Tracking

> No constitution violations — table intentionally empty.
