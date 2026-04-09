# ikai Development Guidelines

Auto-generated from all feature plans. Last updated: 2026-04-09

## Active Technologies
- TypeScript 5.x (Node.js 20 LTS) + `@supabase/supabase-js`, `@duckdb/node-api`, `@modelcontextprotocol/sdk` v1.x, VS Code Extension API, `force-graph` (webview), Supabase Auth (GitHub/Google OAuth) (001-federated-knowledge-graph)
- Supabase (managed PostgreSQL + Row-Level Security) as cloud canonical store + DuckDB (`@duckdb/node-api`) for local projection cache at `~/.ikai-data/` (001-federated-knowledge-graph)

- TypeScript 5.x (Node.js 20 LTS) + DuckDB (local projection), VS Code Extension API, MCP SDK, OAuth libraries (GitHub/Google), force-graph (webview visualization) (001-federated-knowledge-graph)

## Project Structure

```text
src/
tests/
```

## Commands

npm test && npm run lint

## Code Style

TypeScript 5.x (Node.js 20 LTS): Follow standard conventions

## Recent Changes
- 001-federated-knowledge-graph: Added TypeScript 5.x (Node.js 20 LTS) + `@supabase/supabase-js`, `@duckdb/node-api`, `@modelcontextprotocol/sdk` v1.x, VS Code Extension API, `force-graph` (webview), Supabase Auth (GitHub/Google OAuth)

- 001-federated-knowledge-graph: Added TypeScript 5.x (Node.js 20 LTS) + DuckDB (local projection), VS Code Extension API, MCP SDK, OAuth libraries (GitHub/Google), force-graph (webview visualization)

<!-- MANUAL ADDITIONS START -->
<!-- MANUAL ADDITIONS END -->
