# ikai — Federated Knowledge Graph for AI Agents

A local-first knowledge graph you own, query from the CLI, expose to AI agents via MCP, and visualize in VS Code. Nodes and edges live in DuckDB on your machine and sync to Supabase as the cloud-canonical store.

---

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Installation](#installation)
3. [Supabase Setup](#supabase-setup)
4. [Environment Variables](#environment-variables)
5. [Build the CLI](#build-the-cli)
6. [First Steps](#first-steps)
7. [Core Commands](#core-commands)
8. [MCP Server](#mcp-server)
9. [VS Code Extension](#vs-code-extension)
10. [Running Tests](#running-tests)
11. [Project Structure](#project-structure)
12. [Architecture at a Glance](#architecture-at-a-glance)

---

## Prerequisites

| Tool | Version | Install |
|------|---------|---------|
| Node.js | 20 LTS | https://nodejs.org or `nvm install 20` |
| pnpm | 9.x | `npm install -g pnpm` |
| Docker | any recent | Required for local Supabase |
| Supabase CLI | latest | `npm install -g supabase` |
| VS Code | 1.90+ | https://code.visualstudio.com (optional, for extension) |

Verify:

```bash
node --version   # v20.x
pnpm --version   # 9.x
docker info      # must be running
supabase --version
```

---

## Installation

```bash
# Clone the repo
git clone <your-repo-url> ikai
cd ikai

# Install all workspace dependencies
pnpm install
```

---

## Supabase Setup

ikai uses Supabase as its cloud-canonical store. You can run it locally with Docker or use a hosted project.

### Option A — Local Supabase (recommended for development)

```bash
# Start a local Supabase instance (uses Docker on port 54321)
supabase start

# Apply the database migrations (nodes, edges, RLS, etc.)
supabase db push --local

# Get your local credentials
supabase status
# Look for:
#   API URL:   http://127.0.0.1:54321
#   anon key:  eyJ...
```

### Option B — Hosted Supabase project

1. Create a project at https://supabase.com
2. Go to **Project Settings → API** and copy the **URL** and **anon key**
3. In the SQL editor, run the migrations manually in order:
   - `packages/cloud-api/migrations/0001_nodes.sql`
   - `packages/cloud-api/migrations/0002_edges.sql`
   - `packages/cloud-api/migrations/0003_supporting_tables.sql`
   - `packages/cloud-api/migrations/0004_rls.sql`

---

## Environment Variables

Create a `.env` file in the repo root (it's gitignored):

```bash
# .env
SUPABASE_URL=http://127.0.0.1:54321        # local, or your hosted URL
SUPABASE_ANON_KEY=eyJ...                   # from `supabase status` or project settings
```

Or export them in your shell:

```bash
export SUPABASE_URL=http://127.0.0.1:54321
export SUPABASE_ANON_KEY=eyJ...
```

The CLI reads `SUPABASE_URL` / `IKAI_SUPABASE_URL` and `SUPABASE_ANON_KEY` / `IKAI_SUPABASE_ANON_KEY` (either name works).

---

## Build the CLI

```bash
# Build all packages
pnpm build

# Or build just the CLI
pnpm --filter @ikai/cli build
```

The CLI binary is at `packages/cli/dist/index.js`.

### Use it without installing globally

```bash
node packages/cli/dist/index.js --version
```

### Install globally

Symlink the built binary into `~/.local/bin` (already in PATH on most Linux setups):

```bash
ln -sf "$PWD/packages/cli/dist/index.js" ~/.local/bin/ikai
ikai --version   # 0.1.0
```

The symlink is live — after any rebuild (`pnpm --filter @ikai/cli build`) the `ikai` command picks up changes automatically with no re-linking needed.

> **Note**: `pnpm link --global` does not work here because pnpm has no `global-bin-dir` configured by default on this system. Use the symlink approach above.

---

## First Steps

### 1. Authenticate

```bash
# Log in via GitHub OAuth (opens a URL in your terminal)
ikai auth login --provider github

# Check auth status
ikai auth status --json
```

After pasting the OAuth URL in your browser, Supabase writes a session token to `~/.ikai-data/auth.json`.

### 2. Add your first node

```bash
ikai add node \
  --title "TypeScript generics" \
  --type concept \
  --namespace "@yourname/notes" \
  --body "Generic types provide reusable abstractions." \
  --json
```

### 3. Add an edge

```bash
ikai add edge \
  --from <node-id-1> \
  --to   <node-id-2> \
  --type relates_to \
  --namespace "@yourname/notes" \
  --json
```

### 4. Traverse the graph

```bash
# BFS from a node, 2 hops
ikai traverse <node-id> --algorithm bfs --depth 2 --json

# Get parents / children
ikai traverse parents <node-id> --json
ikai traverse children <node-id> --json
```

### 5. Ingest a document

```bash
# Point at any markdown or text file
# The --extracted flag accepts a JSON array of { title, type, body, confidence } objects
ikai ingest ./notes.md \
  --namespace "@yourname/notes" \
  --extracted '[{"title":"TypeScript","type":"concept","confidence":0.9}]'
```

### 6. Lint the graph

```bash
ikai lint --namespace "@yourname/notes" --json
```

Reports: orphans, stale nodes (confidence decay), missing backlinks, redundant edges, cycles.

### 7. Render wiki pages

```bash
# Render all nodes in a namespace to ~/.ikai-data/wiki/
ikai render --all --namespace "@yourname/notes"
```

---

## Core Commands

```
ikai auth login|logout|status    Authentication
ikai add node                    Create a node
ikai add edge                    Create an edge
ikai update node <id>            Update a node
ikai remove node <id>            Delete a node and its edges
ikai remove edge <id>            Delete an edge
ikai ingest <path>               Ingest a document into the graph
ikai traverse <id>               BFS/DFS/k-hop/shortest-path traversal
ikai traverse parents <id>       Direct parents
ikai traverse children <id>      Direct children
ikai traverse tree <id>          Full tree from a node
ikai traverse explain <id>       Path explanation to another node
ikai traverse context <id>       Relevant subgraph for AI context
ikai lint                        Health check (orphans, stale, cycles, etc.)
ikai render                      Generate markdown wiki pages
ikai graph --namespace <ns>      Export full graph as JSON
ikai hubs --namespace <ns>       Top hub nodes by PageRank
ikai grant --namespace <ns>      Grant/revoke collaborator access
ikai propose edge                Propose a cross-namespace edge
ikai mount <path>                Mount a .ikai-context.yaml context file
ikai publish <namespace>         Publish namespace to subscriptions registry
ikai subscribe <namespace>       Subscribe to an external namespace
ikai sync                        Pull diffs from subscribed namespaces
ikai --version                   Show version
```

All commands accept `--json` to get machine-readable output.

---

## MCP Server

The MCP server is a thin stdio adapter that lets AI agents (Claude, Cursor, Copilot, etc.) call ikai commands as tools.

### Build and run

```bash
pnpm --filter @ikai/mcp-server build

# Run the MCP server (connects via stdio)
node packages/mcp-server/dist/index.js
```

### Connect to Claude Desktop

Add to your `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) or the equivalent on Linux (`~/.config/claude/config.json`):

```json
{
  "mcpServers": {
    "ikai": {
      "command": "node",
      "args": ["/absolute/path/to/ikai/packages/mcp-server/dist/index.js"],
      "env": {
        "SUPABASE_URL": "http://127.0.0.1:54321",
        "SUPABASE_ANON_KEY": "eyJ..."
      }
    }
  }
}
```

### Available MCP tools

| Tool | Description |
|------|-------------|
| `ikai_ingest` | Ingest a document into the graph |
| `ikai_add_node` | Create a node |
| `ikai_add_edge` | Create an edge |
| `ikai_update_node` | Update a node |
| `ikai_remove` | Delete a node or edge |
| `ikai_traverse` | BFS/DFS/k-hop traversal |
| `ikai_parents` | Get parent nodes |
| `ikai_children` | Get child nodes |
| `ikai_context` | Get AI context subgraph |
| `ikai_hubs` | Top hub nodes |
| `ikai_explain` | Explain path between nodes |
| `ikai_lint` | Run health check |
| `ikai_render` | Regenerate wiki pages |
| `ikai_sync` | Pull from subscribed namespaces |
| `ikai_publish` | Publish a namespace |

The `ikai_index` resource (`ikai://index`) exposes your wiki index to the model.

---

## VS Code Extension

### Development mode

```bash
pnpm --filter @ikai/vscode-extension build
```

1. Open the `packages/vscode-extension/` folder in VS Code
2. Press **F5** to launch the Extension Development Host
3. In the new window, open the Command Palette (`Ctrl+Shift+P`) and run:
   - `IKAI: Open Graph Panel` — interactive force-directed graph  
   - `IKAI: Attach Node to Chat` — pin a node into Copilot context

The graph panel polls `ikai graph --namespace <ns> --json` every 10 seconds and renders a live force-directed visualization.

### Copilot integration

The extension registers two LM tools visible to GitHub Copilot:
- `ikai_get_node` — look up a node by ID or title
- `ikai_get_context` — pull the relevant subgraph for a query

And a `@ikai` chat participant you can use directly in the Copilot chat panel.

> **Note**: The extension never connects directly to Supabase. All data flows through the CLI.

---

## Running Tests

```bash
# All contract + integration tests (no live Supabase required)
pnpm test

# Watch mode during development
node_modules/.bin/vitest --config vitest.config.ts
```

Test output:

```
 Test Files  10 passed (10)
      Tests  77 passed | 1 skipped (78)
```

The skipped test is the E2E round-trip (`T095`) which needs a live Supabase instance.

### Test categories

| Path | What it tests |
|------|---------------|
| `tests/contract/cli-output-shapes.test.ts` | All `--json` output shapes match contracts |
| `tests/contract/mcp-schema-validation.test.ts` | MCP tool parameter schemas |
| `tests/contract/mcp-tools.test.ts` | MCP tool registration correctness |
| `tests/contract/graph-algorithms.test.ts` | BFS, DFS, k-hop, shortest-path, topo-sort |
| `tests/contract/dedup.test.ts` | Title similarity dedup logic |
| `tests/contract/dedup-rate.test.ts` | < 5% false-negative rate on duplicate pairs |
| `tests/contract/stale-detection.test.ts` | Confidence decay / stale node detection |
| `tests/contract/performance.test.ts` | BFS on 10k-node graph in < 3s |
| `tests/contract/rls-bypass.test.ts` | RLS policy structure verification |
| `tests/integration/setup-verification.test.ts` | Project structure sanity checks |

---

## Project Structure

```
ikai/
├── packages/
│   ├── cli/                     PRIMARY — all application logic lives here
│   │   └── src/
│   │       ├── commands/        CLI command handlers (add, traverse, lint, ...)
│   │       ├── schema/          TypeScript types + validation
│   │       ├── store/           CloudStore (Supabase) + LocalStore (DuckDB) + StoreRouter
│   │       ├── graph/           Traversal algorithms (BFS, DFS, k-hop, shortest-path, ...)
│   │       ├── analysis/        Advanced analysis (betweenness, community, SCC, link-prediction)
│   │       ├── ingest/          Document ingestion pipeline + title dedup
│   │       ├── render/          Wiki page + index + log renderers
│   │       ├── lint/            Orphan, stale, backlink, cycle detectors
│   │       ├── auth/            OAuth token storage + namespace authority tiers
│   │       └── output/          --json / human formatter
│   ├── mcp-server/              Thin stdio MCP adapter — calls ikai CLI
│   ├── vscode-extension/        Graph panel + LM tools + @ikai chat participant
│   └── cloud-api/
│       └── migrations/          Supabase SQL migrations (0001–0004)
├── tests/
│   ├── contract/                Output shape + algorithm + security tests
│   ├── integration/             End-to-end tests (require live Supabase)
│   └── fixtures/                Sample graphs (sample-graph.json, issues-graph.json)
├── scripts/
│   ├── bash/                    ingest-pipeline.sh, sync-and-review.sh, health-check.sh
│   └── powershell/              Windows equivalents
├── specs/001-federated-knowledge-graph/   Feature specification + tasks
├── tsconfig.base.json           Shared strict TypeScript config
├── pnpm-workspace.yaml
└── vitest.config.ts             Root-level test config
```

---

## Architecture at a Glance

```
User / AI Agent
      │
      ├── CLI (ikai ...)              ← primary interface, owns all logic
      ├── MCP Server (stdio)          ← thin wrapper: tool call → ikai <cmd> --json
      └── VS Code Extension           ← visualization only, reads CLI --json output
                │
                ▼
         StoreRouter
         ┌─────────────────────────────┐
         │  Write: cloud first         │
         │  Read:  local first         │
         │  Offline: read-only         │
         └──────┬──────────────────────┘
                │
        ┌───────┴────────┐
        ▼                ▼
   Supabase           DuckDB
  (cloud store)   (~/.ikai-data/graph.db)
  PostgreSQL +     local projection cache
  Row-Level
  Security
```

Local data lives at `~/.ikai-data/`:
- `graph.db` — DuckDB projection cache
- `wiki/` — rendered markdown wiki pages
- `wiki/index.md` — node title index
- `wiki/log.md` — append-only operation log
- `auth.json` — stored OAuth tokens (mode 600)
