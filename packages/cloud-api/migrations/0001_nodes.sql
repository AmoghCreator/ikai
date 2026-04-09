-- Migration 0001: nodes table
-- Date: 2026-04-09

CREATE TABLE IF NOT EXISTS nodes (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  namespace     TEXT NOT NULL,
  type          TEXT NOT NULL CHECK (type IN ('concept', 'entity', 'claim', 'source', 'question', 'synthesis')),
  title         TEXT NOT NULL CHECK (char_length(title) <= 500 AND char_length(trim(title)) > 0),
  body          TEXT,
  sources       TEXT[] NOT NULL DEFAULT '{}',
  confidence    FLOAT NOT NULL DEFAULT 1.0 CHECK (confidence >= 0.0 AND confidence <= 1.0),
  authority     TEXT NOT NULL,
  last_confirmed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes per data-model.md
CREATE INDEX IF NOT EXISTS nodes_namespace_title_idx ON nodes (namespace, title);
CREATE INDEX IF NOT EXISTS nodes_namespace_idx ON nodes (namespace);
CREATE INDEX IF NOT EXISTS nodes_type_idx ON nodes (type);
CREATE INDEX IF NOT EXISTS nodes_last_confirmed_at_idx ON nodes (last_confirmed_at);

-- Namespace format check
ALTER TABLE nodes ADD CONSTRAINT nodes_namespace_format
  CHECK (namespace ~ '^@[a-z0-9_-]+/[a-z0-9_-]+$');

-- Auto-update updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER nodes_updated_at_trigger
  BEFORE UPDATE ON nodes
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
