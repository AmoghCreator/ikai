-- Migration 0005: Drop confidence column, add section node type
-- Date: 2026-04-11

-- Drop confidence column from nodes
ALTER TABLE nodes DROP COLUMN IF EXISTS confidence;

-- Add 'section' to node type CHECK constraint
-- PostgreSQL does not support modifying CHECK constraints in-place;
-- drop and recreate the constraint.
ALTER TABLE nodes DROP CONSTRAINT IF EXISTS nodes_type_check;
ALTER TABLE nodes ADD CONSTRAINT nodes_type_check
  CHECK (type IN ('concept', 'entity', 'claim', 'source', 'question', 'synthesis', 'section'));
