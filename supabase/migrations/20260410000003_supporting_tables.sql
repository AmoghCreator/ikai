-- Migration 0003: supporting tables
-- Date: 2026-04-09

-- Namespace Grants
CREATE TABLE IF NOT EXISTS namespace_grants (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  namespace   TEXT NOT NULL,
  granted_to  TEXT NOT NULL,
  permission  TEXT NOT NULL CHECK (permission IN ('read', 'write')),
  granted_by  TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT namespace_grants_unique UNIQUE (namespace, granted_to)
);

CREATE INDEX IF NOT EXISTS namespace_grants_namespace_idx ON namespace_grants (namespace);
CREATE INDEX IF NOT EXISTS namespace_grants_granted_to_idx ON namespace_grants (granted_to);

-- Operation Log (append-only)
CREATE TABLE IF NOT EXISTS operation_log (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operation   TEXT NOT NULL,
  namespace   TEXT NOT NULL,
  target_id   UUID,
  actor       TEXT NOT NULL,
  payload     JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS operation_log_namespace_idx ON operation_log (namespace);
CREATE INDEX IF NOT EXISTS operation_log_actor_idx ON operation_log (actor);
CREATE INDEX IF NOT EXISTS operation_log_created_at_idx ON operation_log (created_at);

-- Raw Sources
CREATE TABLE IF NOT EXISTS raw_sources (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  namespace    TEXT NOT NULL,
  filename     TEXT NOT NULL,
  content_hash TEXT NOT NULL UNIQUE,
  storage_path TEXT NOT NULL,
  ingested_by  TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS raw_sources_namespace_idx ON raw_sources (namespace);
CREATE INDEX IF NOT EXISTS raw_sources_content_hash_idx ON raw_sources (content_hash);

-- Subscriptions
CREATE TABLE IF NOT EXISTS subscriptions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  namespace    TEXT NOT NULL,
  subscriber   TEXT NOT NULL,
  synced_at    TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT subscriptions_unique UNIQUE (namespace, subscriber)
);

CREATE INDEX IF NOT EXISTS subscriptions_subscriber_idx ON subscriptions (subscriber);
CREATE INDEX IF NOT EXISTS subscriptions_namespace_idx ON subscriptions (namespace);
