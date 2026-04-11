-- Migration 0004: Row-Level Security
-- Date: 2026-04-09

-- Enable RLS on all tables
ALTER TABLE nodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE edges ENABLE ROW LEVEL SECURITY;
ALTER TABLE namespace_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE operation_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE raw_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- NODES policies
-- ============================================================

-- Read: owner, collaborators, subscribers
CREATE POLICY "nodes_read" ON nodes FOR SELECT
  USING (
    split_part(namespace, '/', 1) = '@' || (auth.jwt()->>'preferred_username')
    OR namespace IN (
      SELECT ng.namespace FROM namespace_grants ng
      WHERE ng.granted_to = auth.jwt()->>'preferred_username'
    )
    OR namespace IN (
      SELECT s.namespace FROM subscriptions s
      WHERE s.subscriber = auth.jwt()->>'preferred_username'
    )
  );

-- Insert: owner or write-granted collaborator
CREATE POLICY "nodes_insert" ON nodes FOR INSERT WITH CHECK (
  split_part(namespace, '/', 1) = '@' || (auth.jwt()->>'preferred_username')
  OR namespace IN (
    SELECT ng.namespace FROM namespace_grants ng
    WHERE ng.granted_to = auth.jwt()->>'preferred_username'
      AND ng.permission = 'write'
  )
);

-- Update: owner or write-granted collaborator
CREATE POLICY "nodes_update" ON nodes FOR UPDATE
  USING (
    split_part(namespace, '/', 1) = '@' || (auth.jwt()->>'preferred_username')
    OR namespace IN (
      SELECT ng.namespace FROM namespace_grants ng
      WHERE ng.granted_to = auth.jwt()->>'preferred_username'
        AND ng.permission = 'write'
    )
  );

-- Delete: owner or write-granted collaborator
CREATE POLICY "nodes_delete" ON nodes FOR DELETE
  USING (
    split_part(namespace, '/', 1) = '@' || (auth.jwt()->>'preferred_username')
    OR namespace IN (
      SELECT ng.namespace FROM namespace_grants ng
      WHERE ng.granted_to = auth.jwt()->>'preferred_username'
        AND ng.permission = 'write'
    )
  );

-- ============================================================
-- EDGES policies
-- ============================================================

CREATE POLICY "edges_read" ON edges FOR SELECT
  USING (
    split_part(namespace, '/', 1) = '@' || (auth.jwt()->>'preferred_username')
    OR namespace IN (
      SELECT ng.namespace FROM namespace_grants ng
      WHERE ng.granted_to = auth.jwt()->>'preferred_username'
    )
    OR namespace IN (
      SELECT s.namespace FROM subscriptions s
      WHERE s.subscriber = auth.jwt()->>'preferred_username'
    )
  );

CREATE POLICY "edges_insert" ON edges FOR INSERT WITH CHECK (
  split_part(namespace, '/', 1) = '@' || (auth.jwt()->>'preferred_username')
  OR namespace IN (
    SELECT ng.namespace FROM namespace_grants ng
    WHERE ng.granted_to = auth.jwt()->>'preferred_username'
      AND ng.permission = 'write'
  )
);

CREATE POLICY "edges_update" ON edges FOR UPDATE
  USING (
    split_part(namespace, '/', 1) = '@' || (auth.jwt()->>'preferred_username')
    OR namespace IN (
      SELECT ng.namespace FROM namespace_grants ng
      WHERE ng.granted_to = auth.jwt()->>'preferred_username'
        AND ng.permission = 'write'
    )
  );

CREATE POLICY "edges_delete" ON edges FOR DELETE
  USING (
    split_part(namespace, '/', 1) = '@' || (auth.jwt()->>'preferred_username')
    OR namespace IN (
      SELECT ng.namespace FROM namespace_grants ng
      WHERE ng.granted_to = auth.jwt()->>'preferred_username'
        AND ng.permission = 'write'
    )
  );

-- ============================================================
-- NAMESPACE_GRANTS policies
-- ============================================================

-- Owner can manage grants for their own namespaces
CREATE POLICY "namespace_grants_read" ON namespace_grants FOR SELECT
  USING (
    split_part(namespace, '/', 1) = '@' || (auth.jwt()->>'preferred_username')
    OR granted_to = auth.jwt()->>'preferred_username'
  );

CREATE POLICY "namespace_grants_insert" ON namespace_grants FOR INSERT WITH CHECK (
  split_part(namespace, '/', 1) = '@' || (auth.jwt()->>'preferred_username')
);

CREATE POLICY "namespace_grants_delete" ON namespace_grants FOR DELETE
  USING (
    split_part(namespace, '/', 1) = '@' || (auth.jwt()->>'preferred_username')
  );

-- ============================================================
-- OPERATION_LOG policies
-- ============================================================

-- Actors can read their own log; namespace owners can read all entries for their namespace
CREATE POLICY "operation_log_read" ON operation_log FOR SELECT
  USING (
    actor = auth.jwt()->>'preferred_username'
    OR split_part(namespace, '/', 1) = '@' || (auth.jwt()->>'preferred_username')
  );

-- Any authenticated user can insert log entries (CLI writes on every mutation)
CREATE POLICY "operation_log_insert" ON operation_log FOR INSERT WITH CHECK (
  actor = auth.jwt()->>'preferred_username'
);

-- ============================================================
-- RAW_SOURCES policies
-- ============================================================

CREATE POLICY "raw_sources_read" ON raw_sources FOR SELECT
  USING (
    split_part(namespace, '/', 1) = '@' || (auth.jwt()->>'preferred_username')
    OR namespace IN (
      SELECT ng.namespace FROM namespace_grants ng
      WHERE ng.granted_to = auth.jwt()->>'preferred_username'
    )
  );

CREATE POLICY "raw_sources_insert" ON raw_sources FOR INSERT WITH CHECK (
  split_part(namespace, '/', 1) = '@' || (auth.jwt()->>'preferred_username')
  OR namespace IN (
    SELECT ng.namespace FROM namespace_grants ng
    WHERE ng.granted_to = auth.jwt()->>'preferred_username'
      AND ng.permission = 'write'
  )
);

-- ============================================================
-- SUBSCRIPTIONS policies
-- ============================================================

CREATE POLICY "subscriptions_read" ON subscriptions FOR SELECT
  USING (
    subscriber = auth.jwt()->>'preferred_username'
    OR split_part(namespace, '/', 1) = '@' || (auth.jwt()->>'preferred_username')
  );

CREATE POLICY "subscriptions_insert" ON subscriptions FOR INSERT WITH CHECK (
  subscriber = auth.jwt()->>'preferred_username'
);

CREATE POLICY "subscriptions_delete" ON subscriptions FOR DELETE
  USING (
    subscriber = auth.jwt()->>'preferred_username'
  );
