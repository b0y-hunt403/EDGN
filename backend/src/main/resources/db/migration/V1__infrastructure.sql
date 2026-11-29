-- ---------------------------------------------------------------------------
-- V1: shared schema infrastructure, reference sequences and helpers.
-- All timestamps are stored in UTC (timestamptz) and every monetary column is an
-- exact NUMERIC (SRS 7.4: reject binary floating-point financial calculations).
-- ---------------------------------------------------------------------------

CREATE SEQUENCE IF NOT EXISTS ngelp_seq_guarantee  AS BIGINT START 1;
CREATE SEQUENCE IF NOT EXISTS ngelp_seq_application AS BIGINT START 1;
CREATE SEQUENCE IF NOT EXISTS ngelp_seq_claim      AS BIGINT START 1;
CREATE SEQUENCE IF NOT EXISTS ngelp_seq_document   AS BIGINT START 1;
CREATE SEQUENCE IF NOT EXISTS ngelp_seq_lifecycle  AS BIGINT START 1;
CREATE SEQUENCE IF NOT EXISTS ngelp_seq_approval   AS BIGINT START 1;
CREATE SEQUENCE IF NOT EXISTS ngelp_seq_dispute    AS BIGINT START 1;

-- Monotonic ordering key for the tamper-evident audit chain.
CREATE SEQUENCE IF NOT EXISTS ngelp_seq_audit AS BIGINT START 1;

-- Helper that stamps audit columns for inserts performed outside JPA (jobs, seeds).
CREATE OR REPLACE FUNCTION ngep_touch_audit() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.created_at IS NULL THEN
    NEW.created_at := now();
  END IF;
  IF NEW.updated_at IS NULL THEN
    NEW.updated_at := now();
  END IF;
  IF NEW.row_version IS NULL THEN
    NEW.row_version := 0;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;