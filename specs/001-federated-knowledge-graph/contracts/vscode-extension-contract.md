# VS Code Extension Contract: IKAI Graph Explorer

**Branch**: `001-federated-knowledge-graph` | **Date**: 2026-04-09

## Extension Manifest (`package.json` contributions)

### Commands

| Command ID | Title | Description |
|-----------|-------|-------------|
| `ikai.openGraphPanel` | IKAI: Open Graph Explorer | Opens the graph visualization webview panel |
| `ikai.attachToChat` | IKAI: Attach Selected Nodes to Chat | Attaches currently selected graph nodes as chat context |
| `ikai.syncGraph` | IKAI: Sync Graph | Triggers `ikai sync` to refresh from cloud store |
| `ikai.authLogin` | IKAI: Sign In | Initiates OAuth flow |
| `ikai.authLogout` | IKAI: Sign Out | Clears auth tokens |

### Views

```json
{
  "viewsContainers": {
    "panel": [
      { "id": "ikai-graph", "title": "IKAI Graph", "icon": "resources/graph-icon.svg" }
    ]
  }
}
```

### Language Model Tools

```json
{
  "languageModelTools": [
    {
      "name": "ikai_get_node",
      "displayName": "Get IKAI graph node",
      "canBeReferencedInPrompt": true,
      "toolReferenceName": "ikai",
      "description": "Retrieve a knowledge node from the IKAI graph by ID or search query."
    },
    {
      "name": "ikai_search_nodes",
      "displayName": "Search IKAI graph",
      "canBeReferencedInPrompt": true,
      "toolReferenceName": "ikaiSearch",
      "description": "Search the knowledge graph by title, type, or namespace."
    },
    {
      "name": "ikai_get_context",
      "displayName": "Get IKAI context for topic",
      "canBeReferencedInPrompt": true,
      "toolReferenceName": "ikaiContext",
      "description": "Assemble optimal knowledge context for a topic from the graph."
    }
  ]
}
```

### Chat Participant

```json
{
  "chatParticipants": [
    {
      "id": "ikai.graph",
      "name": "ikai",
      "fullName": "IKAI Knowledge Graph",
      "description": "Ask questions about your knowledge graph, ingest sources, or explore connections.",
      "isSticky": false
    }
  ]
}
```

## Webview ↔ Extension Host Protocol

Communication between the graph webview and the extension host uses `postMessage`.

### Webview → Extension Host

```typescript
// Request graph data for visualization
{ type: 'getGraphData', payload: { namespace?: string, filter?: { type?: string, search?: string } } }

// User clicked a node
{ type: 'nodeSelected', payload: { nodeId: string } }

// User wants to attach nodes to chat
{ type: 'attachToChat', payload: { nodeIds: string[] } }

// User triggered a traversal from the webview
{ type: 'traverse', payload: { nodeId: string, algorithm: string, depth: number } }
```

### Extension Host → Webview

```typescript
// Graph data for rendering
{ type: 'graphData', payload: { nodes: Node[], edges: Edge[] } }

// Node detail for inspector panel
{ type: 'nodeDetail', payload: { node: Node, inEdges: Edge[], outEdges: Edge[] } }

// Graph updated (after ingest/mutation) — webview should re-render
{ type: 'graphUpdated', payload: { affectedNodes: string[] } }

// Status messages
{ type: 'status', payload: { message: string, level: 'info' | 'warn' | 'error' } }
```

## Graph Webview Rendering Contract

The webview receives `{ nodes, edges }` and renders using `force-graph`:

```typescript
interface GraphNode {
  id: string;
  title: string;
  type: 'concept' | 'entity' | 'claim' | 'source' | 'question' | 'synthesis';
  namespace: string;
  confidence: number;
  selected?: boolean;
}

interface GraphEdge {
  id: string;
  source: string;  // from_node
  target: string;  // to_node
  type: string;
  weight: number;
}
```

### Visual Encoding

| Node Type | Color | Shape |
|-----------|-------|-------|
| concept | Teal (#01696f) | Circle |
| entity | Green (#437a22) | Circle |
| claim | Amber (#964219) | Circle |
| source | Blue (#006494) | Circle |
| question | Purple (#7a39bb) | Circle |
| synthesis | Teal (lighter) | Circle |

- Node radius: proportional to `confidence` (min 4px, max 16px)
- Edge color: Muted grey, with `contradicts` edges in red
- Edge thickness: proportional to `weight`
- Selected nodes: highlighted border + glow effect
