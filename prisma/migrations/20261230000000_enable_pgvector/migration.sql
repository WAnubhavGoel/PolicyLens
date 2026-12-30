-- Phase 0 additive migration: enable pgvector extension before any vector columns exist.
-- Rollback (only safe when no vector columns or indexes depend on it):
--   DROP EXTENSION IF EXISTS vector;
CREATE EXTENSION IF NOT EXISTS vector;
