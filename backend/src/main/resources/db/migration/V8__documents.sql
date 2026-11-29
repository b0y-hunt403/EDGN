-- ---------------------------------------------------------------------------
-- V8: secure documents with checksums and access policy (SRS 4.13, 8.5).
-- ---------------------------------------------------------------------------

CREATE TABLE document (
  id                 UUID PRIMARY KEY,
  reference          VARCHAR(60)  NOT NULL,
  institution_id     UUID         NOT NULL REFERENCES institution(id),
  object_type        VARCHAR(60)  NOT NULL,
  object_id          VARCHAR(64)  NOT NULL,
  object_reference   VARCHAR(80),
  document_type      VARCHAR(60)  NOT NULL,
  file_name          VARCHAR(300) NOT NULL,
  content_type       VARCHAR(120) NOT NULL,
  size_bytes         BIGINT       NOT NULL,
  checksum           VARCHAR(64)  NOT NULL,
  storage_key        VARCHAR(400) NOT NULL,
  status             VARCHAR(20)  NOT NULL DEFAULT 'QUARANTINED',
  legal_hold         BOOLEAN      NOT NULL DEFAULT FALSE,
  retention_until    TIMESTAMPTZ,
  uploaded_by        VARCHAR(160),
  classification     VARCHAR(30)  NOT NULL DEFAULT 'INSTITUTIONAL_CONFIDENTIAL',
  row_version        BIGINT       NOT NULL DEFAULT 0,
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_by         VARCHAR(120),
  updated_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_by         VARCHAR(120),
  correlation_id     VARCHAR(64),
  CONSTRAINT ux_document_reference UNIQUE (reference),
  CONSTRAINT ck_document_status CHECK (status IN ('QUARANTINED','VALIDATED','REJECTED','SUPERSEDED','ARCHIVED')),
  CONSTRAINT ck_document_size CHECK (size_bytes > 0)
);
CREATE INDEX ix_document_institution ON document(institution_id);
CREATE INDEX ix_document_object ON document(object_type, object_id);
CREATE INDEX ix_document_checksum ON document(checksum);
CREATE TRIGGER trg_document_touch BEFORE INSERT ON document
  FOR EACH ROW EXECUTE FUNCTION ngep_touch_audit();

-- A legally significant signed instrument may never be silently replaced
-- (SRS 4.13): the checksum is immutable once the document is validated.
CREATE OR REPLACE FUNCTION ngep_protect_signed_document() RETURNS TRIGGER AS $$
BEGIN
  IF OLD.status = 'VALIDATED' AND NEW.checksum IS DISTINCT FROM OLD.checksum THEN
    RAISE EXCEPTION 'Validated document % content may not be modified; upload a new version', OLD.reference;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_document_integrity BEFORE UPDATE ON document
  FOR EACH ROW EXECUTE FUNCTION ngep_protect_signed_document();