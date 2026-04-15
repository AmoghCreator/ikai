# ikai — Federated Knowledge Graph for AI Agents

A local-first knowledge graph you own, query from the CLI, and visualize in VS Code. Nodes and edges live in Markdown files on your machine and sync to Supabase as the optional cloud store.

---

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Installation](#installation)
3. [Supabase Setup](#supabase-setup)
4. [Environment Variables](#environment-variables)
5. [Build the CLI](#build-the-cli)
6. [First Steps](#first-steps)
7. [Core Commands](#core-commands)
8. [Cloud API](#cloud-api)
9. [VS Code Extension](#vs-code-extension)
10. [Running Tests](#running-tests)
11. [Project Structure](#project-structure)
12. [Architecture at a Glance](#architecture-at-a-glance)

---

## Prerequisites

| Tool         | Version    | Install                                                 |
| ------------ | ---------- | ------------------------------------------------------- |
| Node.js      | 20 LTS     | https://nodejs.org or `nvm install 20`                |
| pnpm         | 9.x        | `npm install -g pnpm`                                 |
| Docker       | any recent | Required for local Supabase                             |
| Supabase CLI | latest     | `npm install -g supabase`                             |
| VS Code      | 1.90+      | https://code.visualstudio.com (optional, for extension) |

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

# Apply the database migrations
# The canonical SQL lives in packages/cloud-api/migrations/.
# supabase/migrations/ contains timestamped copies for the CLI.
# If supabase/migrations/ is empty or missing, copy them first:
#   mkdir -p supabase/migrations
#   cp packages/cloud-api/migrations/*.sql supabase/migrations/
# Then apply:
supabase db reset

# Get your local credentials
supabase status
# Look for:
#   API URL:   http://127.0.0.1:54321
#   anon key:  eyJ...
```

> **Troubleshooting: `Error [OFFLINE]: Cloud store is unreachable`**
>
> This means the CLI's health check (`SELECT id FROM nodes LIMIT 1`) returned an error — almost always because the `nodes` table doesn't exist in Supabase.
>
> **Root cause**: Supabase CLI only reads migrations from `supabase/migrations/` (with `YYYYMMDDHHmmss_` timestamp prefixes). The canonical SQL files live in `packages/cloud-api/migrations/` with `0001_` prefixes. If the copy step was skipped, `supabase start` creates a blank database with no tables, and every `ikai` write command fails with OFFLINE.
>
> **Fix**:
>
> ```bash
> # Verify tables exist
> psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
>   -c "SELECT tablename FROM pg_tables WHERE schemaname='public'"
>
> # If empty, apply migrations manually:
> for f in packages/cloud-api/migrations/*.sql; do
>   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -f "$f"
> done
> ```

### Option B — Hosted Supabase project

1. Create a project at https://supabase.com
2. Go to **Project Settings → API** and copy the **URL** and **anon key**
3. In the SQL editor, run the migrations manually in order:
   - `packages/cloud-api/migrations/0001_nodes.sql`
   - `packages/cloud-api/migrations/0002_edges.sql`
   - `packages/cloud-api/migrations/0003_supporting_tables.sql`
   - `packages/cloud-api/migrations/0004_rls.sql`
   - `packages/cloud-api/migrations/0005_drop_confidence_add_section.sql`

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

### 1. Initialize a namespace

```bash
# Create a local namespace (creates .ikai/ + nodes/ directories)
ikai init my-notes

# Or initialize in the current directory
cd my-project && ikai init .
```

### 2. Authenticate (optional — required only for remote sync)

```bash
# Log in via GitHub OAuth (opens a URL in your terminal)
ikai auth login --provider github

# Check auth status
ikai auth status --json
```

### 3. Add your first node

```bash
ikai add node \
  --title "TypeScript generics" \
  --type concept \
  --body "Generic types provide reusable abstractions." \
  --json
```

### 4. Add an edge

```bash
ikai add edge \
  --from <node-id-1> \
  --to   <node-id-2> \
  --type supports \
  --json
```

Valid edge types: `contradicts`, `supports`, `defines`, `extends`, `derived_from`, `mentions`, `proposes_change_to`.

### 5. Check status and sync

```bash
# See local changes
ikai status

# Push to remote (requires auth + remote configured)
ikai remote add prod https://your-supabase.co <anon-key>
ikai push
```

### 6. Traverse the graph

```bash
# BFS from a node, 2 hops
ikai traverse <node-id> --algo bfs --depth 2 --json

# Get parents / children (these are top-level commands, not traverse subcommands)
ikai parents <node-id> --json
ikai children <node-id> --json

# Full tree from a node
ikai tree <node-id> --depth 3 --json

# Node summary + provenance
ikai explain <node-id> --json

# Optimal subgraph for LLM context
ikai context <node-id> --max-nodes 20 --json
```

### 5. Ingest a document

```bash
# Point at any markdown or text file
# The --extracted flag takes a path to an LLM extraction JSON file, or - for stdin
ikai ingest ./notes.md \
  --namespace "@yourname/notes" \
  --extracted ./extraction.json

# Or pipe from stdin
echo '{...}' | ikai ingest ./notes.md \
  --namespace "@yourname/notes" \
  --extracted -
```

### 6. Lint the graph

```bash
ikai lint --namespace "@yourname/notes" --json
```

Reports: orphans, stale nodes (last confirmed >180 days ago), missing backlinks, redundant edges, cycles.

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
ikai traverse <id>               BFS/DFS/k-hop/shortest-path traversal (--algo bfs|dfs|khop|shortest-path)
ikai parents <id>                Direct parents (incoming edges)
ikai children <id>               Direct children (outgoing edges)
ikai tree <id>                   Bounded hierarchy from a node
ikai explain <id>                Summary + provenance + top neighbors
ikai context <id>                Optimal subgraph for LLM context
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
ikai version                     Show version
ikai --version                   Show version (short form)
```

All commands accept `--json` to get machine-readable output.

---

## Cloud API

The `packages/cloud-api/` package contains the Supabase schema and migration files. It has no build step — it's a SQL-only package.

### Migrations

| File                           | Creates                                                                     | Description                                                                                                                                                                                     |
| ------------------------------ | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0001_nodes.sql`             | `nodes` table                                                             | UUID PK, namespace (validated format `@user/project`), type enum (concept, entity, claim, source, question, synthesis, section), auto-updated timestamps                                      |
| `0002_edges.sql`             | `edges` table                                                             | FK to nodes, type enum (contradicts, supports, defines, extends, derived_from, mentions, proposes_change_to), weight [0.0–1.0], no self-loops, unique constraint on (from_node, to_node, type) |
| `0003_supporting_tables.sql` | `namespace_grants`, `operation_log`, `raw_sources`, `subscriptions` | Collaboration grants, append-only operation log (JSONB), ingested source tracking (content_hash unique), namespace subscriptions                                                                |
| `0004_rls.sql`               | Row-Level Security policies                                                 | RLS enabled on all 6 tables with policies for owner, collaborators (via grants), and subscribers                                                                                                |

### Scripts

```bash
# Push migrations to your Supabase instance
pnpm --filter @ikai/cloud-api db:push

# Reset database (destructive — drops and recreates all tables)
s
# Run migration tests
pnpm --filter @ikai/cloud-api test
```

### Migration tests

The migration test suite at `packages/cloud-api/tests/migrations.test.ts` validates that the SQL files parse correctly and define the expected schema.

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

# Run package-level tests (cloud-api migration tests, etc.)
pnpm test:packages

# Watch mode during development
npx vitest --config vitest.config.ts
```

### Test categories

| Path                                                | What it tests                                |
| --------------------------------------------------- | -------------------------------------------- |
| `tests/contract/cli-output-shapes.test.ts`        | All `--json` output shapes match contracts |
| `tests/contract/graph-algorithms.test.ts`         | BFS, DFS, k-hop, shortest-path, topo-sort    |
| `tests/contract/dedup.test.ts`                    | Title similarity dedup logic                 |
| `tests/contract/dedup-rate.test.ts`               | < 5% false-negative rate on duplicate pairs  |
| `tests/contract/stale-detection.test.ts`          | Time-based stale node detection              |
| `tests/contract/performance.test.ts`              | BFS on 10k-node graph in < 3s                |
| `tests/contract/rls-bypass.test.ts`               | RLS policy structure verification            |
| `tests/contract/skill-template-structure.test.ts` | SKILL.md file validation                     |
| `tests/integration/setup-verification.test.ts`    | Project structure sanity checks              |
| `packages/cloud-api/tests/migrations.test.ts`     | SQL migration schema verification            |

---

## Resetting Local Data

Data now lives in **two places**:

| Location                   | Contents                                                                                  | Source of truth?     |
| -------------------------- | ----------------------------------------------------------------------------------------- | -------------------- |
| `~/.ikai-data/`          | `graph.db` (DuckDB cache), `auth.json`, `remotes.json`, `namespace-registry.json` | No — derived/config |
| `<namespace-dir>/.ikai/` | `graph.json`, `config.yaml`, `sources/`                                             | **Yes**        |
| `<namespace-dir>/nodes/` | One `.md` file per node                                                                 | **Yes**        |

The canonical data is the `.md` files + `graph.json` inside each namespace directory. DuckDB (`~/.ikai-data/graph.db`) is a query cache loaded from `graph.json` at runtime — it can always be regenerated.

### Clear the DuckDB cache only (safe — rebuilt on next command)

```bash
rm -f ~/.ikai-data/graph.db
```

### Clear all global ikai data (keeps namespace directories intact)

```bash
# Removes DuckDB cache, namespace registry, and remotes config
# Does NOT touch your namespace directories or .md files
rm -f ~/.ikai-data/graph.db \
       ~/.ikai-data/namespace-registry.json \
       ~/.ikai-data/remotes.json
```

### Delete a specific namespace entirely

```bash
# Remove the namespace directory (all .md files + graph.json)
rm -rf /path/to/my-notes

# The registry entry becomes stale — clean it by re-running:
ikai namespaces   # shows "(missing)" for the deleted path
```

### Complete wipe (nuclear)

```bash
# 1. Delete all namespace directories you created
rm -rf /path/to/my-notes /path/to/other-ns

# 2. Delete all global ikai state
rm -rf ~/.ikai-data
```

> **Auth and remotes are also in `~/.ikai-data/`** — a complete wipe logs you out and removes all remote configs. Re-run `ikai auth login` and `ikai remote add` afterwards.

To also reset the cloud (Supabase) side, truncate the tables in your Supabase instance:

```sql
-- Run in the Supabase SQL editor or via psql
TRUNCATE nodes, edges, raw_sources, operation_log CASCADE;
```

Or if using a local Supabase instance:

```bash
# Drops and recreates all tables — destructive
pnpm --filter @ikai/cloud-api db:reset
```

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
│   │       ├── local/           Local-first file operations (node-file, graph-index, namespace)
│   │       ├── sync/            Push/pull/clone sync logic + diff engine
│   │       ├── render/          Wiki page + index + log renderers
│   │       ├── lint/            Orphan, stale, backlink, cycle detectors
│   │       ├── auth/            OAuth token storage + namespace authority tiers
│   │       └── output/          --json / human formatter
│   ├── vscode-extension/        Graph panel + LM tools + @ikai chat participant
│   └── cloud-api/               Supabase schema — SQL-only, no build step
│       ├── migrations/          Supabase SQL migrations (0001–0005)
│       └── tests/               Migration schema validation tests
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
      └── VS Code Extension           ← visualization only, reads CLI --json output
                │
                ▼
         StoreRouter
         ┌─────────────────────────────┐
         │  Local namespace detected:  │
         │    reads .ikai/graph.json   │
         │    loads into DuckDB cache  │
         │  No namespace / push/pull:  │
         │    uses Supabase (optional) │
         └──────┬──────────────────────┘
                │
        ┌───────┴────────────────┐
        ▼                        ▼
  nodes/*.md              Supabase (optional)
  .ikai/graph.json        cloud canonical store
  ← source of truth       PostgreSQL + RLS
        │
        ▼
     DuckDB
  (~/.ikai-data/graph.db)
  query cache — rebuilt
  from graph.json at runtime
```

Local data lives in two places:

**Global** (`~/.ikai-data/`):

- `graph.db` — DuckDB query cache (loaded from `graph.json` at runtime, safe to delete)
- `namespace-registry.json` — index of all locally cloned namespaces
- `remotes.json` — named Supabase connections (mode 600)
- `auth.json` — stored OAuth tokens (mode 600)

**Per-namespace** (`<namespace-dir>/`):

- `.ikai/graph.json` — canonical node/edge index (**source of truth**)
- `.ikai/config.yaml` — namespace name, remote, sync timestamps
- `.ikai/sources/` — raw ingested files
- `nodes/*.md` — one Markdown file per node (**source of truth**)
