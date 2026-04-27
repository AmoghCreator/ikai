# ikai — Federated Knowledge Graph System for AI Agents

[![npm version](https://img.shields.io/npm/v/ikai-cli.svg)](https://www.npmjs.com/package/ikai-cli)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Ikai is inspired by Andrej Karpathy's LLM wiki idea: instead of treating an LLM as a stateless chat box, give it a persistent body of knowledge it can grow over time.

Ikai turns documents, notes, and other sources into a knowledge graph you own. The CLI is the application. VS Code is one interface. Store the graph locally, query it from the terminal or extension, connect it across namespaces, and optionally sync it to remotes.

## What ikai is

- A persistent knowledge graph for agents, not a one-shot chat wrapper
- Local-first by default: your graph lives in `nodes/*.md` and `.ikai/graph.json`
- Federated by design: query one namespace or the full accessible graph
- Workflow-driven: ingest, query, connect, and maintenance are explicit loops
- Not limited to VS Code: the CLI works from terminals, automation, and other editors

## The demo flow

This is the cleanest way to understand ikai:

1. `ikai init` creates a fresh namespace and scaffolds the agent-facing files.
2. `ikai ingest` adds one small source document from a prepared extraction JSON.
3. `ikai render --all` refreshes `wiki/`, `wiki/index.md`, and `wiki/log.md`.
4. Query the new namespace with `search`, `resolve`, `explain`, and `traverse`.
5. Open the graph panel or use `ikai graph` with no `--namespace` to expand to all accessible namespaces.
6. Run the connect workflow to propose cross-document or cross-namespace edges.
7. Query again and compare the richer result.

`connect` is currently best thought of as a guided workflow, not a single monolithic CLI command. In practice it is driven by `ikai analyse`, `ikai search`, and `ikai add edge`, usually from an agent inside VS Code.

## Quick install

### CLI

```bash
npm install -g ikai-cli
ikai --version
```

Requires Node.js 20+.

### VS Code extension

Search for `IKAI` in the Extensions panel, or install it directly:

```bash
code --install-extension ikai.ikai-vscode
```

The extension shells out to the CLI, so install the CLI first.

## Five-minute walkthrough

### 1. Start a namespace

```bash
mkdir ikai-demo
cd ikai-demo
ikai init .
```

On first run, ikai asks for a username and creates a namespace like `@yourname/ikai-demo`.

In a fresh folder, the result looks roughly like this:

```text
ikai-demo/
├── .ikai/
│   ├── config.yaml
│   ├── graph.json
│   └── sources/
├── .github/
│   ├── copilot-instructions.md
│   └── skills/
├── AGENTS.md
├── CLAUDE.md
└── nodes/
```

That scaffold is part of the point: a namespace is not just a folder of notes, it is a graph plus the agent instructions needed to operate on it.

### 2. Ingest one small source

Ikai separates extraction from ingest. Today, `ikai ingest` expects a structured extraction JSON produced upstream by an agent or another LLM step. That keeps the CLI deterministic and makes demo runs fast.

```bash
ikai ingest ./raw/demo.md \
  --extracted ./raw/demo.extraction.json
```

Local ingest will:

- copy the raw source into `.ikai/sources/`
- create or update node files in `nodes/`
- update `.ikai/graph.json`
- create the source node and intra-document edges

If you want the rendered wiki artifacts refreshed as part of the flow, run:

```bash
ikai render --all
```

That rebuilds the graph index from the markdown nodes and regenerates `wiki/`, `wiki/index.md`, and `wiki/log.md`.

### 3. Query the new namespace

The fastest query path is:

```bash
ikai search "your keyword" --namespace @yourname/ikai-demo --llm
ikai resolve "Node Title" --llm
ikai explain <short-id> --llm
ikai traverse <short-id> --algo bfs --depth 1 --llm
ikai context <short-id> --max-nodes 10 --llm
```

Use this pattern:

1. `search` to discover titles.
2. `resolve` to get the short ID.
3. `explain` to inspect one node.
4. `traverse` to expand outward.
5. `context` when you want an LLM-optimized surrounding set.

### 4. Expand from one namespace to the full graph

When you want the broader picture, omit `--namespace`:

```bash
ikai graph --json
ikai search "your keyword" --llm
ikai namespaces --json
```

`ikai graph` without `--namespace` returns all accessible namespaces, which is what the graph panel uses for the wider view.

In VS Code, open `IKAI: Open Graph Panel` to visualize the graph and move from the single-namespace view into the federated one.

### 5. Run the connect workflow

After ingest, the next useful question is usually not “what is in this document?” but “how does this connect to what I already know?”

Today, connect is a workflow built from existing commands:

```bash
ikai analyse --namespace @yourname/ikai-demo --algo link-predict-content --limit 20 --llm
ikai search "shared keyword" --llm
ikai add edge --from <id-a> --to <id-b> --type supports
ikai render --all
```

Use these rules of thumb:

- For within-document missed links, use structural predictors like `link-predict`, `link-predict-jaccard`, or `link-predict-adamic`.
- For cross-document or cross-namespace discovery, use `link-predict-content` and `search`.
- Confirm edges before adding them.

If you are demoing this from VS Code, the natural phrasing is: “find connections between the new nodes and the rest of my graph,” or “search across namespaces.”

### 6. Track and sync changes

Ikai already supports local change tracking and optional remote sync:

```bash
ikai status
ikai diff
ikai remote add <name> <url> <anon-key>
ikai push
ikai pull
```

This is the beginning of a versioned knowledge workflow. It is not positioned as a drop-in Git replacement yet, but the shape is there: inspect changes locally, sync when ready, and keep the graph as durable project state.

## Mental model

Think of ikai as four layers:

| Layer | Lives in | Role | Source of truth? |
|---|---|---|---|
| Raw sources | `.ikai/sources/` | Immutable copies of ingested files | No |
| Graph | `nodes/*.md` and `.ikai/graph.json` | Canonical local knowledge base | Yes |
| Wiki | `wiki/` | Rendered projection for browsing | No |
| Cache and config | `~/.ikai-data/` | Auth, remotes, registry, caches | No |

Two practical rules follow from this:

- Edit nodes through `ikai` commands, not by hand-editing rendered wiki pages.
- Treat `wiki/` as a projection. Rebuild it with `ikai render --all`.

## Interfaces

### CLI

The CLI is the primary surface. Everything else builds on it.

### VS Code extension

The extension adds:

- `IKAI: Open Graph Panel` for graph visualization
- `IKAI: Attach Node to Chat`
- LM tools such as `ikai_get_node`, `ikai_get_context`, `ikai_search`, `ikai_resolve`, and `ikai_traverse`
- a lightweight `@ikai` chat participant for `explain`, `traverse`, and `lint`

### Outside VS Code

Ikai is not VS Code-only. Because the CLI is the real application surface, it can be driven from terminals, scripts, automation, and other editors that can call shell commands.

## Federation and remotes

Ikai starts local, but it is meant to connect larger loops.

- `ikai search` can span all namespaces.
- `ikai graph` without `--namespace` exports the full accessible graph.
- `ikai namespaces` shows local and remote namespaces together.
- `ikai remote add`, `push`, `pull`, and `clone` are the current practical remote path.
- `publish`, `subscribe`, and `sync` exist as early federation primitives and should be treated as experimental.

## Command map

Most day-to-day work falls into these groups:

```bash
# Setup
ikai init .
ikai namespaces --json
ikai remote list

# Ingest
ikai ingest <file> --extracted <json>
ikai sources --namespace <ns> --llm
ikai render --all

# Query
ikai search "query" --llm
ikai resolve "title" --llm
ikai explain <short-id> --llm
ikai traverse <short-id> --algo bfs --depth 1 --llm
ikai context <short-id> --max-nodes 20 --llm
ikai graph --json

# Connect / analysis
ikai analyse --namespace <ns> --algo link-predict-content --limit 20 --llm
ikai add edge --from <id-a> --to <id-b> --type supports
ikai update node <id> --body "..."

# Change tracking / sync
ikai status
ikai diff
ikai push
ikai pull
```

All commands accept `--json` for machine-readable output. Many read-heavy commands also accept `--llm` for compact, title-centric output.

## Development

### Prerequisites

- Node.js 20 LTS
- pnpm 9.x

### Setup

```bash
git clone https://github.com/AmoghCreator/ikai.git
cd ikai
pnpm install
pnpm build
```

### Useful developer commands

```bash
pnpm test
pnpm test:packages
pnpm lint

pnpm --filter ./packages/cli build
pnpm --filter ./packages/vscode-extension build
```

### Repo shape

```text
packages/
├── cli/                # CLI commands, graph logic, ingest, render, lint, sync
├── cloud-api/          # Database migrations and cloud-facing pieces
└── vscode-extension/   # Graph panel, LM tools, chat participant

tests/                  # Contract and integration tests
scripts/                # Bash and PowerShell automation
specs/                  # Feature specs and plans
```

## License

[MIT](LICENSE)

---

## Quick Install

### CLI

```bash
npm install -g ikai-cli
```

Requires Node.js 20+. Verify:

```bash
ikai --version
```

### VS Code Extension

Search **"IKAI"** in the VS Code Extensions panel (`Ctrl+Shift+X`), or:

```bash
code --install-extension ikai.ikai-vscode
```

> The extension calls the CLI under the hood — install the CLI first.

---

## Uninstall

### CLI

```bash
npm uninstall -g ikai-cli
```

To also remove local data:

```bash
rm -rf ~/.ikai-data
```

> This deletes the DuckDB cache, auth tokens, remote configs, and namespace registry. Your namespace directories (where `nodes/*.md` live) are untouched — delete those manually if needed.

### VS Code Extension

Open Extensions panel → find **IKAI** → click **Uninstall**. Or:

```bash
code --uninstall-extension ikai.ikai-vscode
```

---

## Getting Started

### 1. Initialize a namespace

```bash
cd my-project
ikai init my-notes
```

This creates `.ikai/` and `nodes/` directories in the current folder.

### 2. Add your first node

```bash
ikai add node \
  --title "TypeScript generics" \
  --type concept \
  --body "Generic types provide reusable abstractions." \
  --json
```

### 3. Add an edge

```bash
ikai add edge \
  --from <node-id-1> \
  --to   <node-id-2> \
  --type supports \
  --json
```

Valid edge types: `contradicts`, `supports`, `defines`, `extends`, `derived_from`, `mentions`, `proposes_change_to`.

### 4. Traverse the graph

```bash
ikai traverse <node-id> --algo bfs --depth 2 --json
ikai explain <node-id> --json
ikai context <node-id> --max-nodes 20 --json
```

### 5. Ingest a document

```bash
ikai ingest ./notes.md --extracted ./extraction.json
```

### 6. Lint the graph

```bash
ikai lint --json
```

Reports orphans, stale nodes, missing backlinks, redundant edges, and cycles.

### 7. Render wiki pages

```bash
ikai render --all
```

---

## Core Commands

```
ikai init <name>                 Initialize a namespace in the current directory
ikai add node                    Create a node
ikai add edge                    Create an edge
ikai update node <id>            Update a node
ikai remove node <id>            Delete a node and its edges
ikai remove edge <id>            Delete an edge
ikai ingest <path>               Ingest a document into the graph
ikai traverse <id>               BFS/DFS/k-hop/shortest-path traversal
ikai parents <id>                Direct parents (incoming edges)
ikai children <id>               Direct children (outgoing edges)
ikai tree <id>                   Bounded hierarchy from a node
ikai explain <id>                Summary + provenance + top neighbors
ikai context <id>                Optimal subgraph for LLM context
ikai search <query>              Keyword search across nodes
ikai resolve <title>             Fuzzy-match a title to its node ID
ikai lint                        Health check (orphans, stale, cycles, etc.)
ikai render                      Generate markdown wiki pages
ikai graph --namespace <ns>      Export full graph as JSON
ikai hubs --namespace <ns>       Top hub nodes by PageRank
ikai status                      Show local changes
ikai --version                   Show version
```

All commands accept `--json` for machine-readable output and `--llm` for compact LLM-optimized output.

---

## VS Code Extension

The extension provides:

- **Graph Panel** — interactive force-directed visualization (`IKAI: Open Graph Panel`)
- **Copilot LM Tools** — `ikai_get_node`, `ikai_get_context`, `ikai_search`, `ikai_resolve`, `ikai_traverse`, `ikai_highlight_traversal`
- **@ikai Chat Participant** — ask questions about your knowledge graph directly in Copilot chat
- **Attach to Chat** — pin a node into Copilot context (`IKAI: Attach Node to Chat`)

All data flows through the CLI.

---

## Data Layout

| Location | Contents | Source of truth? |
|---|---|---|
| `<project>/.ikai/` | `graph.json`, `config.yaml`, `sources/` | **Yes** |
| `<project>/nodes/` | One `.md` file per node | **Yes** |
| `~/.ikai-data/` | `graph.db` (DuckDB cache), config files | No — derived/config |

The canonical data is the `.md` files + `graph.json` inside each namespace directory. The DuckDB cache at `~/.ikai-data/graph.db` is rebuilt automatically from `graph.json` on every command.

---

## Development (Contributing)

### Prerequisites

| Tool | Version |
|---|---|
| Node.js | 20 LTS |
| pnpm | 9.x |

### Setup

```bash
git clone https://github.com/AmoghCreator/ikai.git
cd ikai
pnpm install
pnpm build
```

### Run the CLI from source

```bash
node packages/cli/dist/index.js --version

# Or symlink for convenience
ln -sf "$PWD/packages/cli/dist/index.js" ~/.local/bin/ikai
```

### Build individual packages

```bash
pnpm --filter ./packages/cli build                # CLI
pnpm --filter ./packages/vscode-extension build   # VS Code extension
```

### Run tests

```bash
# All contract + integration tests
pnpm test

# Package-level tests
pnpm test:packages

# Watch mode
npx vitest --config vitest.config.ts
```

### Project Structure

```
ikai/
├── packages/
│   ├── cli/                     All application logic
│   │   └── src/
│   │       ├── commands/        CLI command handlers
│   │       ├── schema/          TypeScript types + validation
│   │       ├── store/           LocalStore + StoreRouter
│   │       ├── graph/           Traversal algorithms (BFS, DFS, k-hop, shortest-path)
│   │       ├── analysis/        Betweenness, community detection, SCC, link prediction
│   │       ├── ingest/          Document ingestion pipeline + title dedup
│   │       ├── local/           Local-first file operations
│   │       ├── sync/            Push/pull/clone + diff engine
│   │       ├── render/          Wiki renderers
│   │       ├── lint/            Graph health detectors
│   │       ├── auth/            OAuth token storage
│   │       └── output/          --json / --llm formatter
│   └── vscode-extension/        Graph panel + LM tools + @ikai chat participant
├── tests/                       Contract + integration tests
├── scripts/                     Bash + PowerShell automation
└── specs/                       Feature specifications
```

---

## Architecture

```
User / AI Agent
      │
      ├── CLI (ikai ...)              ← primary interface
      └── VS Code Extension           ← visualization, calls CLI
                │
                ▼
         StoreRouter
         ┌──────────────────────────┐
         │  Local: .ikai/graph.json │
         │    → DuckDB query cache  │
         └──────┬───────────────────┘
                │
                ▼
          nodes/*.md
          .ikai/graph.json
          ← source of truth
```

---

## License

[MIT](LICENSE)
