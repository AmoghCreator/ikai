# CLI Contract: Local-First Restructure

**Feature**: 003-local-first-restructure  
**Date**: 2026-04-11

## New Commands

### `ikai init`

Create a new namespace directory with `.ikai/` structure.

```
ikai init <name>
ikai init .
```

| Flag | Type | Default | Description |
|------|------|---------|-------------|
| `<name>` | positional | — | Directory name to create. Use `.` for current directory. |
| `--json` | boolean | false | Output as JSON |

**Behavior**:
- `ikai init research` → creates `./research/.ikai/` + `./research/nodes/`
- `ikai init .` → prompts for namespace name, creates `./.ikai/` + `./nodes/` in cwd
- Auto-detects username from auth → namespace `@<username>/<name>`
- If not authenticated → uses `@local/<name>` placeholder
- If remote(s) exist in `~/.ikai-data/remotes.json` → prompts to select one (or skip)
- Creates empty `graph.json`, `config.yaml`, `sources/` dir
- Registers namespace in `~/.ikai-data/namespace-registry.json`
- Refuses if `.ikai/config.yaml` already exists in target

**JSON output (success)**:
```json
{
  "status": "ok",
  "namespace": "@alice/research",
  "path": "/home/alice/research",
  "remote": "prod"
}
```

---

### `ikai status`

Show local changes relative to graph.json.

```
ikai status
```

| Flag | Type | Default | Description |
|------|------|---------|-------------|
| `--json` | boolean | false | Output as JSON |

**Behavior**:
- Must be run from inside a namespace directory (or child)
- Computes SHA-256 of each `.md` file in `nodes/`, compares against `graph.json` `content_hash`
- Categories: modified, new, deleted, parse-error, unchanged

**Human output**:
```
Namespace: @alice/research
Remote: prod (last synced: 2026-04-11 10:00)

Modified:  nodes/kg-guided-expansion.md (body changed)
           nodes/abstract.md (edge added)
New:       nodes/my-synthesis.md
Deleted:   nodes/old-claim.md
Error:     nodes/bad-frontmatter.md (invalid YAML at line 3)
Unchanged: 12 nodes
```

**JSON output**:
```json
{
  "status": "ok",
  "namespace": "@alice/research",
  "modified": [{"file": "nodes/kg-guided-expansion.md", "changes": ["body"]}],
  "new": [{"file": "nodes/my-synthesis.md"}],
  "deleted": [{"file": "nodes/old-claim.md", "id": "uuid"}],
  "errors": [{"file": "nodes/bad-frontmatter.md", "message": "invalid YAML at line 3"}],
  "unchanged": 12
}
```

---

### `ikai diff`

Show specific changes for a node file.

```
ikai diff [node-file]
```

| Flag | Type | Default | Description |
|------|------|---------|-------------|
| `[node-file]` | positional | — | Optional path to specific node `.md` file. If omitted, shows all diffs. |
| `--json` | boolean | false | Output as JSON |

**Behavior**:
- Compares `.md` file content against `graph.json` entry
- Shows: body text changes (unified diff format), frontmatter property changes

---

### `ikai push`

Upload local changes to remote.

```
ikai push
```

| Flag | Type | Default | Description |
|------|------|---------|-------------|
| `--remote <name>` | string | default remote | Use a specific named remote |
| `--dry-run` | boolean | false | Show what would be pushed without pushing |
| `--json` | boolean | false | Output as JSON |

**Behavior**:
- Requires authentication (`ikai auth login`)
- Requires remote configured (`.ikai/config.yaml` or `--remote`)
- Validates write access to namespace before sending data
- Computes diff (local vs graph.json) → uploads new/modified, deletes removed
- Updates `graph.json` content hashes and `config.yaml` `last_synced_at`
- If read-only access → error with `ikai propose` hint
- If no changes → "Nothing to push"

**JSON output (success)**:
```json
{
  "status": "ok",
  "pushed": {"created": 1, "updated": 2, "deleted": 0},
  "namespace": "@alice/research",
  "remote": "prod"
}
```

---

### `ikai pull`

Download remote changes to local.

```
ikai pull
```

| Flag | Type | Default | Description |
|------|------|---------|-------------|
| `--remote <name>` | string | default remote | Use a specific named remote |
| `--force` | boolean | false | Overwrite local changes on conflict (preserves local-only nodes) |
| `--json` | boolean | false | Output as JSON |

**Behavior**:
- Requires authentication and remote
- Fetches remote nodes with `updated_at` > `last_synced_at`
- Non-conflicting changes applied automatically (write .md files, update graph.json)
- Conflicting changes (local edited + remote changed) → halt with conflict list
- `--force` → overwrite conflicting local nodes with remote version

**JSON output (conflict)**:
```json
{
  "status": "conflict",
  "conflicts": [
    {"file": "nodes/kg-guided-expansion.md", "id": "uuid", "local_hash": "sha256:...", "remote_updated_at": "..."}
  ],
  "applied": {"created": 5, "updated": 2}
}
```

---

### `ikai clone`

Clone a remote namespace to a local directory.

```
ikai clone <namespace>
```

| Flag | Type | Default | Description |
|------|------|---------|-------------|
| `<namespace>` | positional | — | Full namespace string, e.g. `@bob/research` |
| `--remote <name>` | string | default remote | Use a specific named remote |
| `--path <dir>` | string | derived from namespace | Override local directory name |
| `--json` | boolean | false | Output as JSON |

**Behavior**:
- Requires authentication and remote
- Creates directory from namespace name (e.g. `@bob/research` → `./research/`)
- Downloads all nodes → writes `.md` files + `graph.json` + `config.yaml`
- Registers in namespace registry
- Refuses if namespace already exists locally

---

### `ikai remote`

Manage named remote connections.

```
ikai remote add <name> <url> <anon-key>
ikai remote list
ikai remote remove <name>
ikai remote set-default <name>
```

All subcommands support `--json`.

**`add`**: Saves to `~/.ikai-data/remotes.json`. First remote added becomes default.  
**`list`**: Shows all remotes with name, URL (masked key), default marker.  
**`remove`**: Deletes from registry. Warns about namespaces using it.  
**`set-default`**: Sets which remote is used when no `--remote` flag is given.

---

### `ikai namespaces`

List all known namespaces.

```
ikai namespaces
```

| Flag | Type | Default | Description |
|------|------|---------|-------------|
| `--shared` | boolean | false | Only show namespaces where user is not owner |
| `--local` | boolean | false | Only show locally cloned namespaces |
| `--json` | boolean | false | Output as JSON |

**Human output**:
```
NAMESPACE                    PATH                        REMOTE    ACCESS
@alice/research              ~/research/                 prod      owner
@alice/code                  ~/projects/myapp/           prod      owner
@bob/distributed-systems     ~/distributed-systems/      prod      read
@core/frontend               (not cloned)                prod      write
```

---

## Modified Commands

### `ikai ingest`

**Change**: Output target changes from cloud store to local `.md` files.

- Creates `.md` files in `nodes/` instead of inserting to Supabase
- Copies raw source to `.ikai/sources/`
- Updates `.ikai/graph.json`
- No longer requires remote connectivity
- `--namespace` flag becomes optional — defaults to `.ikai/config.yaml` namespace

### `ikai add node`

**Change**: Creates a `.md` file in `nodes/` instead of inserting to cloud.

- Generates UUID, writes frontmatter + body to `nodes/<slug>.md`
- Updates `graph.json`
- `--namespace` defaults to `.ikai/config.yaml`

### `ikai add edge`

**Change**: Updates the frontmatter of the source node's `.md` file.

- Adds edge to frontmatter of the `--from` node's file
- Updates `graph.json`

### `ikai update node`

**Change**: Modifies the `.md` file directly.

- Updates frontmatter fields and/or body
- Updates `graph.json`

### `ikai remove`

**Change**: Deletes the `.md` file.

- Removes file from `nodes/`
- For nodes: also removes edges referencing the node from other `.md` files
- Updates `graph.json`

### `ikai lint`

**Change**: Adds `--sync` flag.

- `ikai lint` — runs all existing lint checks against `graph.json`
- `ikai lint --sync` — reads all `.md` files, updates `graph.json` from any manual edits, then lints

### `ikai traverse`, `ikai search`, `ikai hubs`

**Change**: Add `--remote` flag.

- Default: operates on local `graph.json` (loaded into DuckDB)
- `--remote`: queries remote Supabase directly (no local files needed)

### `ikai render`

**Change**: Reads from `graph.json` and `nodes/`. Writes to `nodes/` instead of `~/.ikai-data/wiki/`.

Note: The primary "render" is now implicit — nodes ARE the rendered output. `ikai render` may be retained for regenerating `graph.json` from `.md` files (equivalent to `ikai lint --sync`).

---

## Deprecated Commands

### `ikai mount`

**Replaced by**: `ikai init` (new namespace) and `ikai clone` (existing remote namespace).

Will be removed or aliased to `clone` with a deprecation warning.

---

## Unchanged Commands

The following commands are not modified by this feature:

- `ikai auth login|logout|status`
- `ikai grant`, `ikai revoke`
- `ikai propose`
- `ikai federation` (publish, subscribe, sync)
- `ikai analyse`
- `ikai graph` (export)
