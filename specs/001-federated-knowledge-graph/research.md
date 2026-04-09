# Research: Federated Knowledge Graph for AI Agents (IKAI)

**Branch**: `001-federated-knowledge-graph` | **Date**: 2026-04-09

## 1. Cloud Data Store

**Decision**: Supabase (managed PostgreSQL) with Row-Level Security for namespace scoping.

**Rationale**: The IKAI node/edge schema is fundamentally relational — UUIDs, enums, floats, string arrays, timestamps — and fits naturally into PostgreSQL tables. Graph traversal (BFS, k-hop, shortest path) can be handled with recursive CTEs in standard SQL, which Postgres handles well at 10k-node scale. Supabase provides: managed Postgres with zero-config, built-in OAuth/SSO via Supabase Auth (GitHub, Google), Row-Level Security policies for namespace-scoped reads/writes without custom middleware, a high-quality TypeScript client (`@supabase/supabase-js`) with real-time subscriptions, and a generous free tier (500MB, 50k MAU). For future complex graph queries, Apache AGE can be enabled as a Postgres extension, adding openCypher query support without migrating off Postgres.

**Alternatives Considered**:
- Neo4j AuraDB — Best graph queries via Cypher, but expensive at small scale ($65/mo minimum), free tier limited and pauses after inactivity, requires separate auth layer.
- Turso (libSQL) — Excellent latency, but no graph extensions, no built-in auth/RLS, weaker type system.
- PlanetScale — MySQL-based, no graph extensions, no RLS, no native arrays, removed free tier.
- Raw self-hosted PostgreSQL — Maximum control but requires managing auth, hosting, backups.
- Custom API over DuckDB — DuckDB is OLAP, not designed for concurrent multi-user writes.

## 2. Graph Visualization Library

**Decision**: `force-graph` (vasturiano) — 2D Canvas-based force-directed graph renderer built on d3-force.

**Rationale**: Purpose-built for interactive force-directed graphs on HTML5 Canvas. Small bundle (~50KB minified) — critical for webview load times. Canvas-based rendering is significantly faster than SVG at 1000 nodes; achieves 30fps+ comfortably. Rich interaction API out of the box: `onNodeClick`, `onNodeHover`, `zoom()`, `centerAt()`, `zoomToFit()`, pan/drag. Simple data format (`{ nodes, links }`) maps directly to the IKAI schema. Custom node rendering via `nodeCanvasObject` for type-colored nodes with labels. No WebGL requirement — Canvas works reliably in all VS Code webview environments. Mature library (8 years, 2k stars, actively maintained).

**Alternatives Considered**:
- Cytoscape.js — Full graph-theory library (~340KB), heavier bundle, default SVG renderer degrades at 1000 nodes.
- Sigma.js v2 — WebGL-based, handles 10k+ nodes, but WebGL in VS Code webviews has driver-dependent rendering issues and requires GLSL shaders for custom nodes.
- d3-force (raw) — The physics engine under force-graph. Using directly means writing all Canvas rendering, zoom/pan, hit detection from scratch.
- vis-network — Heavyweight (~500KB), legacy API, periods of reduced maintenance.

## 3. DuckDB in Node.js/TypeScript

**Decision**: `@duckdb/node-api` (v1.5.1) — the official next-generation DuckDB Node.js bindings.

**Rationale**: The original `duckdb` npm package is officially deprecated. The replacement `@duckdb/node-api` (405k weekly downloads) is a ground-up rewrite: native Promise support, first-class TypeScript types, DuckDB-specific API, wraps released binaries (no native compilation on install). For IKAI's use case (CRUD on nodes/edges, SQL traversals via recursive CTEs), the API is straightforward: `connection.run()`, `connection.runAndReadAll()`, prepared statements.

**Pitfalls**:
- Native addon — won't run in VS Code webview, only in extension host (Node.js). Webview communicates via message passing.
- Single-writer — DuckDB is single-process access. Use one instance in extension host, serialize writes.
- Not for WASM in extension — `duckdb-wasm` adds ~20MB, unnecessary with Node.js access.

## 4. VS Code API for Chat Context Integration

**Decision**: Language Model Tool API (`vscode.lm.registerTool`) as primary mechanism, supplemented with a Chat Participant (`@ikai`).

**Rationale**: Three mechanisms available as of 2026:
1. **Language Model Tools** (primary): Register tools via `contributes.languageModelTools` and `vscode.lm.registerTool()`. When user selects nodes in webview, tools like `get_graph_node` return node content as `LanguageModelToolResult`. Agent mode invokes these automatically. Users can explicitly reference via `#toolName`.
2. **Chat Participant** (`@ikai`): For dedicated graph conversations. Full control over prompt construction, access to `request.model` for LLM calls, rich responses via `ChatResponseStream`.
3. **No direct "attach arbitrary context" API** exists. Supported patterns: register tools that Copilot calls, create own participant, or provide chat variables (unified under Tool API via `canBeReferencedInPrompt`).

**Alternatives Considered**:
- MCP Server registered via extension — works but adds extra process indirection when extension host already has direct DuckDB access. Reserved for standalone CLI MCP server.

## 5. MCP SDK for TypeScript

**Decision**: `@modelcontextprotocol/sdk` v1.x (v1.29.0) — mature, stable, production-ready.

**Rationale**: 28.7M weekly downloads, 12.1k GitHub stars, 176 contributors, backed by Anthropic. Provides: `stdio` and Streamable HTTP transports, `McpServer` class with `.tool()`, `.resource()`, `.prompt()` registration, Zod-validated input schemas. Each IKAI CLI operation maps to a registered tool. `stdio` is the primary transport (agents spawn MCP server as subprocess).

**Alternatives Considered**:
- Building directly on JSON-RPC — unnecessary complexity, SDK handles transport negotiation, message framing, capability negotiation.
- Waiting for v2 (pre-alpha) — v1.x is production-ready today, migration path expected to be straightforward.

## Technical Context Resolution

| Unknown | Resolved To |
|---------|-------------|
| Cloud store provider | Supabase (managed PostgreSQL + Auth + RLS) |
| Local projection engine | DuckDB via `@duckdb/node-api` |
| Graph viz library | `force-graph` (vasturiano, Canvas-based) |
| Chat context API | Language Model Tool API + Chat Participant |
| MCP SDK | `@modelcontextprotocol/sdk` v1.x |
| Auth mechanism | Supabase Auth (wraps GitHub/Google OAuth) |
| Transport for MCP | stdio (primary), HTTP (remote) |
