-- Migration 001: Baseline extensions, tenants, institutions, users, core tables & tamper-evident audit

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version     VARCHAR(80) PRIMARY KEY,
  name        VARCHAR(200) NOT NULL,
  checksum    VARCHAR(64) NOT NULL,
  applied_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tenant (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code        VARCHAR(50) UNIQUE NOT NULL,
  name        VARCHAR(250) NOT NULL,
  status      VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS institution (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID REFERENCES tenant(id),
  code                VARCHAR(40) UNIQUE NOT NULL,
  legal_name          VARCHAR(250) NOT NULL,
  trading_name        VARCHAR(250),
  institution_type    VARCHAR(30) NOT NULL,
  status              VARCHAR(30) NOT NULL DEFAULT 'PENDING_VERIFICATION',
  registration_number VARCHAR(80),
  tin                 VARCHAR(40),
  licence_reference   VARCHAR(120),
  contact_email       VARCHAR(254),
  contact_phone       VARCHAR(40),
  country_code        VARCHAR(3) NOT NULL DEFAULT 'ETH',
  region              VARCHAR(80),
  city                VARCHAR(120),
  address             VARCHAR(400),
  data_sharing_scope  VARCHAR(200) NOT NULL DEFAULT 'STANDARD',
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE institution ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES tenant(id);
ALTER TABLE institution ADD COLUMN IF NOT EXISTS tin VARCHAR(40);
ALTER TABLE institution ADD COLUMN IF NOT EXISTS data_sharing_scope VARCHAR(200) NOT NULL DEFAULT 'STANDARD';
CREATE INDEX IF NOT EXISTS ix_institution_status ON institution(status);
CREATE INDEX IF NOT EXISTS ix_institution_type ON institution(institution_type);
CREATE INDEX IF NOT EXISTS ix_institution_tenant ON institution(tenant_id);

CREATE TABLE IF NOT EXISTS platform_user (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email                VARCHAR(254) UNIQUE NOT NULL,
  password_hash        VARCHAR(255) NOT NULL,
  full_name            VARCHAR(200) NOT NULL,
  job_title            VARCHAR(120),
  phone                VARCHAR(40),
  status               VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  role_code            VARCHAR(60) NOT NULL,
  institution_id       UUID REFERENCES institution(id),
  email_verified       BOOLEAN NOT NULL DEFAULT FALSE,
  phone_verified       BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_required         BOOLEAN NOT NULL DEFAULT FALSE,
  failed_login_count   INT NOT NULL DEFAULT 0,
  locked_until         TIMESTAMPTZ,
  last_login_at        TIMESTAMPTZ,
  password_changed_at  TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE platform_user ALTER COLUMN password_hash TYPE VARCHAR(255);
ALTER TABLE platform_user ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE platform_user ADD COLUMN IF NOT EXISTS phone_verified BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE platform_user ADD COLUMN IF NOT EXISTS mfa_required BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE platform_user ADD COLUMN IF NOT EXISTS failed_login_count INT NOT NULL DEFAULT 0;
ALTER TABLE platform_user ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ;
ALTER TABLE platform_user ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS ix_platform_user_email ON platform_user(lower(email));
CREATE INDEX IF NOT EXISTS ix_platform_user_institution ON platform_user(institution_id);

CREATE TABLE IF NOT EXISTS audit_event (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sequence_no           BIGINT GENERATED ALWAYS AS IDENTITY,
  actor_email           VARCHAR(254),
  actor_user_id         UUID REFERENCES platform_user(id),
  institution_id        UUID REFERENCES institution(id),
  tenant_id             UUID REFERENCES tenant(id),
  action                VARCHAR(120) NOT NULL,
  entity_type           VARCHAR(60),
  entity_id             UUID,
  detail                VARCHAR(1000),
  correlation_id        VARCHAR(80),
  previous_state        VARCHAR(60),
  resulting_state       VARCHAR(60),
  authorization_outcome VARCHAR(30) NOT NULL DEFAULT 'ALLOWED',
  rule_version          VARCHAR(60),
  prev_hash             VARCHAR(64),
  event_hash            VARCHAR(64),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE audit_event ADD COLUMN IF NOT EXISTS sequence_no BIGINT GENERATED ALWAYS AS IDENTITY;
ALTER TABLE audit_event ADD COLUMN IF NOT EXISTS actor_user_id UUID REFERENCES platform_user(id);
ALTER TABLE audit_event ADD COLUMN IF NOT EXISTS institution_id UUID REFERENCES institution(id);
ALTER TABLE audit_event ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES tenant(id);
ALTER TABLE audit_event ADD COLUMN IF NOT EXISTS correlation_id VARCHAR(80);
ALTER TABLE audit_event ADD COLUMN IF NOT EXISTS previous_state VARCHAR(60);
ALTER TABLE audit_event ADD COLUMN IF NOT EXISTS resulting_state VARCHAR(60);
ALTER TABLE audit_event ADD COLUMN IF NOT EXISTS authorization_outcome VARCHAR(30) NOT NULL DEFAULT 'ALLOWED';
ALTER TABLE audit_event ADD COLUMN IF NOT EXISTS rule_version VARCHAR(60);
ALTER TABLE audit_event ADD COLUMN IF NOT EXISTS prev_hash VARCHAR(64);
ALTER TABLE audit_event ADD COLUMN IF NOT EXISTS event_hash VARCHAR(64);
ALTER TABLE audit_event ALTER COLUMN detail TYPE VARCHAR(1000);
CREATE INDEX IF NOT EXISTS ix_audit_created ON audit_event(created_at DESC);
CREATE INDEX IF NOT EXISTS ix_audit_institution ON audit_event(institution_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_audit_correlation ON audit_event(correlation_id);

CREATE OR REPLACE FUNCTION prevent_audit_mutation()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'NGELP audit_event table is append-only and immutable';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_no_update ON audit_event;
CREATE TRIGGER trg_audit_no_update
  BEFORE UPDATE OR DELETE ON audit_event
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_mutation();
