# Quickstart: IKAI Development

**Branch**: `001-federated-knowledge-graph` | **Date**: 2026-04-09

## Prerequisites

- Node.js 20 LTS
- pnpm (monorepo package manager)
- VS Code (for extension development)
- Supabase CLI (`npx supabase`) or a Supabase project for cloud store
- DuckDB installed (for local projection testing)

## Setup

```bash
# Clone and install
git clone <repo> && cd ikai
pnpm install

# Start local Supabase (uses Docker)
npx supabase start

# Apply database migrations
npx supabase db push

# Build all packages
pnpm build
```

## Monorepo Structure

```
packages/
  cli/             → PRIMARY — ikai CLI, owns ALL application logic
  mcp-server/      → thin adapter, translates tool calls → CLI commands
  vscode-extension/→ view only — graph visualization + chat context
  cloud-api/       → Supabase schema, migrations, RLS policies
scripts/
  bash/            → multi-step CLI automation helpers (Linux/macOS)
  powershell/      → multi-step CLI automation helpers (Windows)
tests/             → contract + integration tests
```

## Development Commands

```bash
# Run CLI locally
pnpm --filter cli dev -- add node --title "Test" --type concept --namespace @dev/test --json

# Run MCP server (stdio)
pnpm --filter mcp-server dev

# Launch VS Code extension in dev mode
# Open packages/vscode-extension/ in VS Code, press F5

# Run all tests
pnpm test

# Run specific package tests
pnpm --filter core test
pnpm --filter cli test
```

## Key Files to Start With

1. `packages/cli/src/graph/` — Graph engine: BFS/DFS/traversal algorithms
2. `packages/cli/src/store/` — DuckDB local projection + Supabase cloud client
3. `packages/cli/src/commands/` — CLI command implementations (ingest, add, traverse, lint, etc.)
4. `packages/cli/src/auth/` — OAuth identity, namespace authority enforcement
5. `packages/mcp-server/src/tools/` — MCP tool registrations (each calls a CLI command)
6. `packages/vscode-extension/src/webview/` — Graph visualization panel (reads CLI `--json` output)

## Testing Strategy

- **Unit**: Vitest for core logic (graph algorithms, schema validation)
- **Contract**: CLI output format assertions, MCP tool schema validation
- **Integration**: End-to-end flows against local Supabase
- **Fixtures**: Sample graphs at `tests/fixtures/` for deterministic testing
