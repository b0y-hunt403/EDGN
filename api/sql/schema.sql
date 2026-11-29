-- NGELP demo schema (NestJS API + Neon Postgres).
-- Non-destructive: every statement is idempotent so the seed can be re-run safely.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS institution (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code                VARCHAR(40) UNIQUE NOT NULL,
  legal_name          VARCHAR(250) NOT NULL,
  trading_name        VARCHAR(250),
  institution_type    VARCHAR(30) NOT NULL,
  status              VARCHAR(30) NOT NULL DEFAULT 'PENDING_VERIFICATION',
  registration_number VARCHAR(80),
  licence_reference   VARCHAR(120),
  contact_email       VARCHAR(254),
  contact_phone       VARCHAR(40),
  country_code        VARCHAR(3) NOT NULL DEFAULT 'ETH',
  region              VARCHAR(80),
  city                VARCHAR(120),
  address             VARCHAR(400),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_institution_status ON institution(status);
CREATE INDEX IF NOT EXISTS ix_institution_type ON institution(institution_type);

CREATE TABLE IF NOT EXISTS platform_user (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email          VARCHAR(254) UNIQUE NOT NULL,
  password_hash  VARCHAR(100) NOT NULL,
  full_name      VARCHAR(200) NOT NULL,
  job_title      VARCHAR(120),
  phone          VARCHAR(40),
  status         VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  role_code      VARCHAR(60) NOT NULL,
  institution_id UUID REFERENCES institution(id),
  last_login_at  TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_platform_user_email ON platform_user(lower(email));

CREATE TABLE IF NOT EXISTS guarantee_application (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference                VARCHAR(40) UNIQUE NOT NULL,
  applicant_name           VARCHAR(250) NOT NULL,
  applicant_institution_id UUID REFERENCES institution(id),
  beneficiary_name         VARCHAR(250) NOT NULL,
  issuer_name              VARCHAR(250) NOT NULL,
  issuer_institution_id    UUID REFERENCES institution(id),
  guarantee_type           VARCHAR(60) NOT NULL,
  amount                   NUMERIC(18,2) NOT NULL,
  currency                 VARCHAR(3) NOT NULL DEFAULT 'ETB',
  contract_reference       VARCHAR(120),
  contract_title           VARCHAR(250),
  tender_value             NUMERIC(18,2),
  effective_date           DATE,
  expiry_date              DATE,
  purpose                  VARCHAR(1000),
  status                   VARCHAR(30) NOT NULL DEFAULT 'SUBMITTED',
  submitted_by             UUID REFERENCES platform_user(id),
  submitted_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_application_applicant ON guarantee_application(applicant_institution_id);
CREATE INDEX IF NOT EXISTS ix_application_issuer ON guarantee_application(issuer_institution_id);
CREATE INDEX IF NOT EXISTS ix_application_status ON guarantee_application(status);

CREATE TABLE IF NOT EXISTS guarantee (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference                VARCHAR(40) UNIQUE NOT NULL,
  application_id           UUID REFERENCES guarantee_application(id),
  applicant_name           VARCHAR(250) NOT NULL,
  applicant_institution_id UUID REFERENCES institution(id),
  beneficiary_name         VARCHAR(250) NOT NULL,
  issuer_name              VARCHAR(250) NOT NULL,
  issuer_institution_id    UUID REFERENCES institution(id),
  guarantee_type           VARCHAR(60) NOT NULL,
  amount                   NUMERIC(18,2) NOT NULL,
  currency                 VARCHAR(3) NOT NULL DEFAULT 'ETB',
  status                   VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  issue_date               DATE NOT NULL,
  expiry_date              DATE NOT NULL,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_guarantee_applicant ON guarantee(applicant_institution_id);
CREATE INDEX IF NOT EXISTS ix_guarantee_issuer ON guarantee(issuer_institution_id);

CREATE TABLE IF NOT EXISTS claim (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference           VARCHAR(40) UNIQUE NOT NULL,
  guarantee_id        UUID REFERENCES guarantee(id),
  guarantee_reference VARCHAR(40),
  claimant_name       VARCHAR(250) NOT NULL,
  amount              NUMERIC(18,2) NOT NULL,
  currency            VARCHAR(3) NOT NULL DEFAULT 'ETB',
  reason              VARCHAR(1000),
  status              VARCHAR(30) NOT NULL DEFAULT 'SUBMITTED',
  submitted_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_event (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_email VARCHAR(254),
  action      VARCHAR(120) NOT NULL,
  entity_type VARCHAR(60),
  entity_id   UUID,
  detail      VARCHAR(500),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_audit_created ON audit_event(created_at DESC);

-- Additive non-destructive columns & lifecycle table for complete workflow persistence.
ALTER TABLE institution ADD COLUMN IF NOT EXISTS tin VARCHAR(40);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS branch VARCHAR(120);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS decision_note VARCHAR(500);
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS verification_reference VARCHAR(50);
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS branch VARCHAR(120);
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS contract_reference VARCHAR(120);
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS contract_title VARCHAR(250);
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS version INT NOT NULL DEFAULT 1;
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS signature_status VARCHAR(30) DEFAULT 'SIGNED';
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS public_visible_amount BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE claim ADD COLUMN IF NOT EXISTS claimant_institution_id UUID REFERENCES institution(id);

CREATE TABLE IF NOT EXISTS lifecycle_request (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference              VARCHAR(40) UNIQUE NOT NULL,
  guarantee_id           UUID REFERENCES guarantee(id),
  guarantee_reference    VARCHAR(40) NOT NULL,
  request_type           VARCHAR(40) NOT NULL,
  requested_value        VARCHAR(250),
  reason                 VARCHAR(1000) NOT NULL,
  status                 VARCHAR(30) NOT NULL DEFAULT 'PENDING_APPROVAL',
  requested_by           UUID REFERENCES platform_user(id),
  institution_id         UUID REFERENCES institution(id),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_lifecycle_guarantee ON lifecycle_request(guarantee_id);
