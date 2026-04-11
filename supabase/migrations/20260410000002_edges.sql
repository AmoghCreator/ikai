-- Migration 0002: edges table
-- Date: 2026-04-09

CREATE TABLE IF NOT EXISTS edges (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  from_node   UUID NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
  to_node     UUID NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
  type        TEXT NOT NULL CHECK (type IN ('contradicts', 'supports', 'defines', 'extends', 'derived_from', 'mentions', 'proposes_change_to')),
  weight      FLOAT NOT NULL DEFAULT 0.5 CHECK (weight >= 0.0 AND weight <= 1.0),
  authored_by TEXT NOT NULL,
  namespace   TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT edges_no_self_loops CHECK (from_node != to_node),
  CONSTRAINT edges_unique_composite UNIQUE (from_node, to_node, type)
);

CREATE INDEX IF NOT EXISTS edges_from_node_idx ON edges (from_node);
CREATE INDEX IF NOT EXISTS edges_to_node_idx ON edges (to_node);
CREATE INDEX IF NOT EXISTS edges_namespace_idx ON edges (namespace);
