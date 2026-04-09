# MCP Tool Contract: IKAI MCP Server

**Branch**: `001-federated-knowledge-graph` | **Date**: 2026-04-09
**Transport**: stdio (primary), Streamable HTTP (remote)
**SDK**: `@modelcontextprotocol/sdk` v1.x

## Tool Registry

Each tool maps 1:1 to a CLI command. The MCP server spawns the CLI as a subprocess with `--json` and parses the output.

### Ingest & Mutation Tools

#### `ikai_ingest`

Ingest a raw source document into the graph.

```json
{
  "name": "ikai_ingest",
  "description": "Ingest a raw source document. Extracts entities, claims, and relationships, runs graph diff, creates/updates nodes and edges, renders wiki pages, updates index.",
  "inputSchema": {
    "type": "object",
    "properties": {
      "source_path": { "type": "string", "description": "Local file path to the source document" },
      "namespace": { "type": "string", "description": "Target namespace, e.g. @alice/research" }
    },
    "required": ["source_path", "namespace"]
  }
}
```

#### `ikai_add_node`

```json
{
  "name": "ikai_add_node",
  "description": "Create a single knowledge node in the graph.",
  "inputSchema": {
    "type": "object",
    "properties": {
      "title": { "type": "string", "description": "Short human-readable title" },
      "type": { "type": "string", "enum": ["concept", "entity", "claim", "source", "question", "synthesis"] },
      "namespace": { "type": "string", "description": "Target namespace" },
      "body": { "type": "string", "description": "Markdown content (optional)" }
    },
    "required": ["title", "type", "namespace"]
  }
}
```

#### `ikai_add_edge`

```json
{
  "name": "ikai_add_edge",
  "description": "Create a typed relationship between two nodes.",
  "inputSchema": {
    "type": "object",
    "properties": {
      "from": { "type": "string", "description": "Source node ID (UUID)" },
      "to": { "type": "string", "description": "Target node ID (UUID)" },
      "type": { "type": "string", "enum": ["contradicts", "supports", "defines", "extends", "derived_from", "mentions", "proposes_change_to"] },
      "weight": { "type": "number", "minimum": 0, "maximum": 1, "description": "Relationship strength (default 0.5)" }
    },
    "required": ["from", "to", "type"]
  }
}
```

#### `ikai_update_node`

```json
{
  "name": "ikai_update_node",
  "description": "Update a node's mutable fields (title, body, confidence).",
  "inputSchema": {
    "type": "object",
    "properties": {
      "id": { "type": "string", "description": "Node UUID" },
      "title": { "type": "string" },
      "body": { "type": "string" },
      "confidence": { "type": "number", "minimum": 0, "maximum": 1 }
    },
    "required": ["id"]
  }
}
```

#### `ikai_remove`

```json
{
  "name": "ikai_remove",
  "description": "Remove a node or edge. Removing a node cascades to all connected edges.",
  "inputSchema": {
    "type": "object",
    "properties": {
      "type": { "type": "string", "enum": ["node", "edge"] },
      "id": { "type": "string", "description": "UUID of the node or edge to remove" }
    },
    "required": ["type", "id"]
  }
}
```

### Traversal Tools

#### `ikai_traverse`

```json
{
  "name": "ikai_traverse",
  "description": "Run a graph traversal algorithm from a node. Returns nodes and edges within the traversal boundary.",
  "inputSchema": {
    "type": "object",
    "properties": {
      "node_id": { "type": "string", "description": "Starting node UUID" },
      "algorithm": { "type": "string", "enum": ["bfs", "dfs", "khop", "shortest-path"] },
      "depth": { "type": "integer", "minimum": 1, "maximum": 10, "description": "Max traversal depth" },
      "k": { "type": "integer", "minimum": 1, "maximum": 5, "description": "Hop count for khop" },
      "direction": { "type": "string", "enum": ["inbound", "outbound", "both"] },
      "to_node": { "type": "string", "description": "Target node for shortest-path" }
    },
    "required": ["node_id", "algorithm"]
  }
}
```

#### `ikai_parents` / `ikai_children`

```json
{
  "name": "ikai_parents",
  "description": "Get all parent nodes (incoming edges) for a node. Shows provenance.",
  "inputSchema": {
    "type": "object",
    "properties": {
      "node_id": { "type": "string", "description": "Node UUID" }
    },
    "required": ["node_id"]
  }
}
```

#### `ikai_hubs`

```json
{
  "name": "ikai_hubs",
  "description": "Get the most important nodes in a namespace by PageRank/degree centrality.",
  "inputSchema": {
    "type": "object",
    "properties": {
      "namespace": { "type": "string", "description": "Namespace to analyze" },
      "limit": { "type": "integer", "minimum": 1, "maximum": 50, "description": "Number of hubs to return" }
    },
    "required": ["namespace"]
  }
}
```

#### `ikai_explain`

```json
{
  "name": "ikai_explain",
  "description": "Get a summary of a node: body, provenance, confidence, and top connected neighbors.",
  "inputSchema": {
    "type": "object",
    "properties": {
      "node_id": { "type": "string", "description": "Node UUID" }
    },
    "required": ["node_id"]
  }
}
```

#### `ikai_context`

```json
{
  "name": "ikai_context",
  "description": "Assemble the optimal node set for LLM prompt context around a topic node.",
  "inputSchema": {
    "type": "object",
    "properties": {
      "node_id": { "type": "string", "description": "Central node UUID" },
      "max_tokens": { "type": "integer", "description": "Approximate token budget for context" }
    },
    "required": ["node_id"]
  }
}
```

### Maintenance Tools

#### `ikai_lint`

```json
{
  "name": "ikai_lint",
  "description": "Run a health check on the knowledge graph. Returns orphan nodes, stale claims, cycles, contradictions, and missing backlinks.",
  "inputSchema": {
    "type": "object",
    "properties": {
      "namespace": { "type": "string", "description": "Scope lint to a namespace (optional)" },
      "suggest": { "type": "boolean", "description": "Include LLM-assisted gap suggestions" }
    }
  }
}
```

#### `ikai_render`

```json
{
  "name": "ikai_render",
  "description": "Regenerate wiki pages from graph nodes.",
  "inputSchema": {
    "type": "object",
    "properties": {
      "node_id": { "type": "string", "description": "Render a single node's wiki page" },
      "all": { "type": "boolean", "description": "Rebuild all wiki pages" }
    }
  }
}
```

### Federation Tools

#### `ikai_sync`

```json
{
  "name": "ikai_sync",
  "description": "Sync all subscribed namespaces from the cloud store. Applies non-conflicting updates and creates proposals for conflicts.",
  "inputSchema": {
    "type": "object",
    "properties": {}
  }
}
```

#### `ikai_publish`

```json
{
  "name": "ikai_publish",
  "description": "Publish a namespace to the federation registry.",
  "inputSchema": {
    "type": "object",
    "properties": {
      "namespace": { "type": "string", "description": "Namespace to publish" }
    },
    "required": ["namespace"]
  }
}
```

## Resources

The MCP server also exposes the graph index as a resource:

```json
{
  "name": "ikai_index",
  "uri": "ikai://index",
  "description": "Content-oriented catalog of all mounted namespaces. Read this first for orientation.",
  "mimeType": "text/markdown"
}
```

## Error Responses

All tools return errors in MCP standard format:

```json
{
  "isError": true,
  "content": [
    { "type": "text", "text": "OFFLINE: Cloud store unreachable. Read-only mode active." }
  ]
}
```

Error codes: `OFFLINE`, `AUTH_REQUIRED`, `NAMESPACE_DENIED`, `NODE_NOT_FOUND`, `DUPLICATE_EDGE`, `SELF_LOOP`, `INVALID_INPUT`.
