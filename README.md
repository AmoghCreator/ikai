# ikai — Knowledge Graph for AI Agents

[![npm version](https://img.shields.io/npm/v/ikai-cli.svg)](https://www.npmjs.com/package/ikai-cli)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A local-first knowledge graph you own, query from the CLI, and visualize in VS Code. Nodes and edges live in Markdown files on your machine.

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
