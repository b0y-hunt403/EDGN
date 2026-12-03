CREATE SEQUENCE IF NOT EXISTS seq_signing_request START WITH 1001 INCREMENT BY 1;

CREATE TABLE IF NOT EXISTS signing_certificate (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id     UUID NOT NULL REFERENCES institution(id) ON DELETE CASCADE,
  subject_dn         VARCHAR(400) NOT NULL,
  serial_number      VARCHAR(160) NOT NULL,
  issuer_dn          VARCHAR(400),
  fingerprint_sha256 VARCHAR(64) NOT NULL,
  valid_from         TIMESTAMPTZ,
  valid_to           TIMESTAMPTZ,
  status             VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  provider_name      VARCHAR(160) NOT NULL,
  provider_mode      VARCHAR(30) NOT NULL DEFAULT 'MANUAL',
  certificate_pem    TEXT,
  created_by_user_id UUID NOT NULL REFERENCES platform_user(id),
  revoked_at         TIMESTAMPTZ,
  revoked_by_user_id UUID REFERENCES platform_user(id),
  revocation_reason  VARCHAR(1000),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (institution_id, fingerprint_sha256),
  CONSTRAINT ck_certificate_status CHECK (status IN ('ACTIVE','REVOKED','EXPIRED')),
  CONSTRAINT ck_certificate_mode CHECK (provider_mode IN ('MANUAL','SANDBOX','PRODUCTION'))
);
CREATE INDEX IF NOT EXISTS ix_certificate_inst ON signing_certificate(institution_id, status);

CREATE TABLE IF NOT EXISTS signing_request (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference           VARCHAR(50) UNIQUE NOT NULL,
  institution_id      UUID NOT NULL REFERENCES institution(id),
  entity_type         VARCHAR(40) NOT NULL,
  entity_id           UUID NOT NULL,
  document_id         UUID REFERENCES document(id),
  document_hash       VARCHAR(64) NOT NULL,
  signature_purpose   VARCHAR(120) NOT NULL DEFAULT 'GUARANTEE_ISSUANCE',
  provider_mode       VARCHAR(30) NOT NULL DEFAULT 'MANUAL',
  provider_name       VARCHAR(160),
  status              VARCHAR(30) NOT NULL DEFAULT 'PENDING',
  requested_by_user_id UUID NOT NULL REFERENCES platform_user(id),
  requested_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  certificate_id      UUID REFERENCES signing_certificate(id),
  signature_format    VARCHAR(60),
  signature_value     TEXT,
  signature_reference VARCHAR(160),
  signer_name         VARCHAR(200),
  signed_at           TIMESTAMPTZ,
  failure_reason      VARCHAR(2000),
  metadata            JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_signing_status CHECK (status IN (
    'PENDING','AWAITING_PROVIDER','SIGNED','VERIFIED','FAILED','CANCELLED'
  )),
  CONSTRAINT ck_signing_mode CHECK (provider_mode IN ('MANUAL','SANDBOX','PRODUCTION'))
);
CREATE INDEX IF NOT EXISTS ix_signing_request_inst ON signing_request(institution_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_signing_request_entity ON signing_request(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS ix_signing_request_status ON signing_request(status);

CREATE TABLE IF NOT EXISTS signature_evidence (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  signing_request_id UUID NOT NULL REFERENCES signing_request(id) ON DELETE CASCADE,
  evidence_type      VARCHAR(60) NOT NULL,
  reference          VARCHAR(200) NOT NULL,
  document_hash      VARCHAR(64) NOT NULL,
  signature_format   VARCHAR(60) NOT NULL,
  is_production      BOOLEAN NOT NULL DEFAULT FALSE,
  signer_name        VARCHAR(200),
  certificate_serial VARCHAR(160),
  recorded_by_user_id UUID REFERENCES platform_user(id),
  metadata           JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_signature_evidence_request ON signature_evidence(signing_request_id, created_at ASC);

DROP TRIGGER IF EXISTS trg_signature_evidence_immutable ON signature_evidence;
CREATE TRIGGER trg_signature_evidence_immutable
  BEFORE UPDATE OR DELETE ON signature_evidence
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_row_mutation();
