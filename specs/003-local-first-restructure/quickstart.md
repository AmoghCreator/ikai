# Quickstart: Local-First Restructure

**Feature**: 003-local-first-restructure  
**Date**: 2026-04-11

## 30-Second Start (Local Only)

```bash
npm i -g ikai
ikai init my-research
cd my-research
ikai ingest paper.md --extracted extraction.json
ikai status
```

That's it. No Supabase, no auth, no config. Nodes are in `nodes/`, editable in any editor.

## With Remote Sync

```bash
# One-time setup
ikai auth login --provider github
ikai remote add prod https://xyz.supabase.co eyJ...

# Create a namespace connected to remote
ikai init my-research              # prompts to select remote
ikai ingest paper.md --extracted extraction.json
ikai push                          # sync to remote

# On another machine
ikai auth login --provider github
ikai remote add prod https://xyz.supabase.co eyJ...
ikai clone @alice/my-research      # pull everything
```

## Directory Structure After Init

```
my-research/
├── .ikai/
│   ├── config.yaml           # namespace: @alice/my-research, remote: prod
│   ├── graph.json            # node/edge index (auto-maintained)
│   └── sources/              # raw ingested documents
└── nodes/                    # your knowledge — browse, edit, search
```

## Key Files

| File | Purpose | Edit directly? |
|------|---------|----------------|
| `nodes/*.md` | Knowledge nodes with YAML frontmatter | **Yes** — this is the point |
| `.ikai/config.yaml` | Namespace config (name, remote) | Rarely |
| `.ikai/graph.json` | Fast index for traversal/diff | **No** — auto-generated |
| `.ikai/sources/*` | Raw ingested documents | **No** — immutable |

## Daily Workflow

```bash
# Morning: pull latest from remote
cd my-research
ikai pull

# Work: ingest sources, edit nodes, add edges
ikai ingest new-paper.md --extracted extraction.json
# ... edit nodes/some-concept.md in your editor ...
# ... add edges in frontmatter ...

# Review changes
ikai status
ikai diff nodes/some-concept.md

# Sync changes to remote
ikai push
```

## Cross-Namespace Query (Without Cloning)

```bash
ikai search "knowledge graphs" --namespace @bob/research --remote
ikai traverse --from <node-id> --bfs --depth 2 --remote
```

## Namespace Management

```bash
ikai namespaces                    # list all
ikai namespaces --local            # only locally cloned
ikai namespaces --shared           # only shared by others
```

## Build & Test

```bash
# From repo root
pnpm install
pnpm --filter @ikai/cli build
pnpm test

# Run CLI locally
node packages/cli/dist/index.js init test-ns
```

## Architecture

```text
packages/
├── cli/src/
│   ├── commands/         # CLI command handlers (init, status, push, pull, etc.)
│   ├── local/            # NEW: filesystem ops (node-file, graph-index, config)
│   ├── sync/             # NEW: push/pull/clone/conflict logic
│   ├── store/            # cloud.ts (remote adapter), local.ts (DuckDB query)
│   ├── graph/            # traversal algorithms (unchanged)
│   ├── ingest/           # extraction pipeline (output target → local files)
│   ├── lint/             # health checks + --sync mode
│   └── auth/             # login, authority, proposals (unchanged)
└── vscode-extension/     # reads nodes/ + .ikai/graph.json from workspace
```

## Key Decisions

1. **`.md` files are source of truth** — `graph.json` is derived and rebuildable
2. **DuckDB is transient** — loaded from `graph.json` at query time, not persisted separately
3. **Remote is optional** — everything works offline, push/pull when ready
4. **No MCP server** — skills call CLI directly via terminal
5. **Credentials in `~/.ikai-data/remotes.json`** — not in namespace directories (never committed)
