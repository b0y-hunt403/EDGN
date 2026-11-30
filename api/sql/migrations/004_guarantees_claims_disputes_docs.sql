-- Migration 004: Guarantees, Versions, Amendments, Extensions, Claims, Settlements, Discharge, Verification, Disputes, Documents

CREATE TABLE IF NOT EXISTS guarantee (
  id                           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference                    VARCHAR(40) UNIQUE NOT NULL,
  verification_reference       VARCHAR(50) UNIQUE,
  application_id               UUID REFERENCES guarantee_application(id),
  product_id                   UUID REFERENCES guarantee_product(id),
  issuer_guarantee_number      VARCHAR(80),
  issuer_confirmation_ref      VARCHAR(80),
  applicant_name               VARCHAR(250) NOT NULL,
  applicant_institution_id     UUID REFERENCES institution(id),
  beneficiary_name             VARCHAR(250) NOT NULL,
  beneficiary_institution_id   UUID REFERENCES institution(id),
  issuer_name                  VARCHAR(250) NOT NULL,
  issuer_institution_id        UUID REFERENCES institution(id),
  guarantee_type               VARCHAR(80) NOT NULL,
  amount                       NUMERIC(18,2) NOT NULL,
  currency                     VARCHAR(3) NOT NULL DEFAULT 'ETB',
  status                       VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  discharge_status             VARCHAR(30) NOT NULL DEFAULT 'NOT_DISCHARGED',
  issue_date                   DATE NOT NULL,
  effective_date               DATE,
  expiry_date                  DATE NOT NULL,
  branch                       VARCHAR(120),
  contract_reference           VARCHAR(120),
  contract_title               VARCHAR(250),
  version                      INT NOT NULL DEFAULT 1,
  signature_status             VARCHAR(30) NOT NULL DEFAULT 'SIGNED',
  signature_algorithm          VARCHAR(40) DEFAULT 'HMAC-SHA256-DEMO',
  signature_validation_result  VARCHAR(60) DEFAULT 'VALID_AUTHORIZED_ISSUER_SEAL',
  document_hash                VARCHAR(64),
  signed_by_user_id            UUID REFERENCES platform_user(id),
  signed_at                    TIMESTAMPTZ,
  discharged_at                TIMESTAMPTZ,
  public_visible_amount        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at                   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                   TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS verification_reference VARCHAR(50);
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS product_id UUID REFERENCES guarantee_product(id);
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS issuer_guarantee_number VARCHAR(80);
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS issuer_confirmation_ref VARCHAR(80);
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS beneficiary_institution_id UUID REFERENCES institution(id);
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS effective_date DATE;
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS branch VARCHAR(120);
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS contract_reference VARCHAR(120);
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS contract_title VARCHAR(250);
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS version INT NOT NULL DEFAULT 1;
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS signature_status VARCHAR(30) DEFAULT 'SIGNED';
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS signature_algorithm VARCHAR(40) DEFAULT 'HMAC-SHA256-DEMO';
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS signature_validation_result VARCHAR(60) DEFAULT 'VALID_AUTHORIZED_ISSUER_SEAL';
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS document_hash VARCHAR(64);
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS signed_by_user_id UUID REFERENCES platform_user(id);
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS signed_at TIMESTAMPTZ;
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS discharge_status VARCHAR(30) NOT NULL DEFAULT 'NOT_DISCHARGED';
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS discharged_at TIMESTAMPTZ;
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS public_visible_amount BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS ix_guarantee_applicant ON guarantee(applicant_institution_id);
CREATE INDEX IF NOT EXISTS ix_guarantee_issuer ON guarantee(issuer_institution_id);
CREATE INDEX IF NOT EXISTS ix_guarantee_beneficiary ON guarantee(beneficiary_institution_id);
CREATE INDEX IF NOT EXISTS ix_guarantee_status ON guarantee(status);

CREATE TABLE IF NOT EXISTS guarantee_version (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guarantee_id      UUID NOT NULL REFERENCES guarantee(id) ON DELETE CASCADE,
  version_no        INT NOT NULL,
  change_type       VARCHAR(40) NOT NULL, -- ISSUANCE | AMENDMENT | EXTENSION | REDUCTION | DISCHARGE
  amount            NUMERIC(18,2) NOT NULL,
  effective_date    DATE NOT NULL,
  expiry_date       DATE NOT NULL,
  terms_snapshot    JSONB NOT NULL DEFAULT '{}'::jsonb,
  document_hash     VARCHAR(64) NOT NULL,
  signed_by_user_id UUID REFERENCES platform_user(id),
  signed_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  reason            VARCHAR(500),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (guarantee_id, version_no)
);

CREATE TABLE IF NOT EXISTS lifecycle_request (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference            VARCHAR(40) UNIQUE NOT NULL,
  guarantee_id         UUID REFERENCES guarantee(id) ON DELETE CASCADE,
  guarantee_reference  VARCHAR(40) NOT NULL,
  request_type         VARCHAR(40) NOT NULL,
  requested_value      VARCHAR(250),
  proposed_amount      NUMERIC(18,2),
  proposed_expiry_date DATE,
  reason               VARCHAR(1000) NOT NULL,
  status               VARCHAR(30) NOT NULL DEFAULT 'PENDING_APPROVAL',
  requested_by         UUID REFERENCES platform_user(id),
  reviewed_by          UUID REFERENCES platform_user(id),
  approved_by          UUID REFERENCES platform_user(id),
  decision_note        VARCHAR(500),
  decided_at           TIMESTAMPTZ,
  institution_id       UUID REFERENCES institution(id),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE lifecycle_request ADD COLUMN IF NOT EXISTS proposed_amount NUMERIC(18,2);
ALTER TABLE lifecycle_request ADD COLUMN IF NOT EXISTS proposed_expiry_date DATE;
ALTER TABLE lifecycle_request ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES platform_user(id);
ALTER TABLE lifecycle_request ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES platform_user(id);
ALTER TABLE lifecycle_request ADD COLUMN IF NOT EXISTS decision_note VARCHAR(500);
ALTER TABLE lifecycle_request ADD COLUMN IF NOT EXISTS decided_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS ix_lifecycle_guarantee ON lifecycle_request(guarantee_id);

CREATE TABLE IF NOT EXISTS guarantee_amendment (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference               VARCHAR(40) UNIQUE NOT NULL,
  guarantee_id            UUID NOT NULL REFERENCES guarantee(id) ON DELETE CASCADE,
  lifecycle_request_id    UUID REFERENCES lifecycle_request(id),
  old_amount              NUMERIC(18,2) NOT NULL,
  new_amount              NUMERIC(18,2) NOT NULL,
  old_expiry_date         DATE NOT NULL,
  new_expiry_date         DATE NOT NULL,
  reason                  VARCHAR(1000) NOT NULL,
  status                  VARCHAR(30) NOT NULL DEFAULT 'PENDING_APPROVAL',
  issuer_confirmation_ref VARCHAR(80),
  requested_by            UUID REFERENCES platform_user(id),
  approved_by             UUID REFERENCES platform_user(id),
  decided_at              TIMESTAMPTZ,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS guarantee_extension (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference               VARCHAR(40) UNIQUE NOT NULL,
  guarantee_id            UUID NOT NULL REFERENCES guarantee(id) ON DELETE CASCADE,
  lifecycle_request_id    UUID REFERENCES lifecycle_request(id),
  old_expiry_date         DATE NOT NULL,
  new_expiry_date         DATE NOT NULL,
  reason                  VARCHAR(1000) NOT NULL,
  status                  VARCHAR(30) NOT NULL DEFAULT 'PENDING_APPROVAL',
  issuer_confirmation_ref VARCHAR(80),
  requested_by            UUID REFERENCES platform_user(id),
  approved_by             UUID REFERENCES platform_user(id),
  decided_at              TIMESTAMPTZ,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS claim (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference                 VARCHAR(40) UNIQUE NOT NULL,
  guarantee_id              UUID REFERENCES guarantee(id),
  guarantee_reference       VARCHAR(40),
  claimant_name             VARCHAR(250) NOT NULL,
  claimant_institution_id   UUID REFERENCES institution(id),
  amount                    NUMERIC(18,2) NOT NULL,
  currency                  VARCHAR(3) NOT NULL DEFAULT 'ETB',
  partial                   BOOLEAN NOT NULL DEFAULT FALSE,
  presentation_deadline     DATE,
  reason                    VARCHAR(1000),
  status                    VARCHAR(30) NOT NULL DEFAULT 'SUBMITTED',
  approved_amount           NUMERIC(18,2),
  rejected_amount           NUMERIC(18,2),
  decision_note             VARCHAR(1000),
  decided_by_user_id        UUID REFERENCES platform_user(id),
  decided_at                TIMESTAMPTZ,
  submitted_by_user_id      UUID REFERENCES platform_user(id),
  submitted_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE claim ADD COLUMN IF NOT EXISTS claimant_institution_id UUID REFERENCES institution(id);
ALTER TABLE claim ADD COLUMN IF NOT EXISTS partial BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE claim ADD COLUMN IF NOT EXISTS presentation_deadline DATE;
ALTER TABLE claim ADD COLUMN IF NOT EXISTS approved_amount NUMERIC(18,2);
ALTER TABLE claim ADD COLUMN IF NOT EXISTS rejected_amount NUMERIC(18,2);
ALTER TABLE claim ADD COLUMN IF NOT EXISTS decision_note VARCHAR(1000);
ALTER TABLE claim ADD COLUMN IF NOT EXISTS decided_by_user_id UUID REFERENCES platform_user(id);
ALTER TABLE claim ADD COLUMN IF NOT EXISTS decided_at TIMESTAMPTZ;
ALTER TABLE claim ADD COLUMN IF NOT EXISTS submitted_by_user_id UUID REFERENCES platform_user(id);
ALTER TABLE claim ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS ix_claim_guarantee ON claim(guarantee_id);
CREATE INDEX IF NOT EXISTS ix_claim_status ON claim(status);

CREATE TABLE IF NOT EXISTS claim_decision (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id           UUID NOT NULL REFERENCES claim(id) ON DELETE CASCADE,
  institution_id     UUID NOT NULL REFERENCES institution(id),
  decision           VARCHAR(40) NOT NULL, -- APPROVED | PARTIALLY_APPROVED | REJECTED | RETURNED
  approved_amount    NUMERIC(18,2),
  rejected_amount    NUMERIC(18,2),
  reason             VARCHAR(1000) NOT NULL,
  decision_reference VARCHAR(80) UNIQUE NOT NULL,
  decided_by_user_id UUID NOT NULL REFERENCES platform_user(id),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS payment_settlement (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference             VARCHAR(50) UNIQUE NOT NULL,
  claim_id              UUID NOT NULL REFERENCES claim(id) ON DELETE CASCADE,
  guarantee_id          UUID NOT NULL REFERENCES guarantee(id),
  institution_id        UUID NOT NULL REFERENCES institution(id),
  payment_reference     VARCHAR(100) NOT NULL,
  payment_status        VARCHAR(40) NOT NULL, -- PENDING | PROCESSING | SETTLED | FAILED | PARTIAL
  amount                NUMERIC(18,2) NOT NULL,
  currency              VARCHAR(3) NOT NULL DEFAULT 'ETB',
  settlement_date       DATE,
  reconciliation_status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
  recorded_by_user_id   UUID REFERENCES platform_user(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS discharge_record (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference               VARCHAR(50) UNIQUE NOT NULL,
  guarantee_id            UUID NOT NULL REFERENCES guarantee(id),
  institution_id          UUID NOT NULL REFERENCES institution(id),
  discharge_type          VARCHAR(40) NOT NULL, -- RELEASE | EXPIRY_DISCHARGE | FULL_SETTLEMENT
  reason                  VARCHAR(1000) NOT NULL,
  issuer_confirmation_ref VARCHAR(80) NOT NULL,
  collateral_released     BOOLEAN NOT NULL DEFAULT FALSE,
  discharged_by_user_id   UUID NOT NULL REFERENCES platform_user(id),
  discharged_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS beneficiary_verification_log (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guarantee_id         UUID REFERENCES guarantee(id),
  reference_queried    VARCHAR(60) NOT NULL,
  verification_channel VARCHAR(30) NOT NULL DEFAULT 'WEB_PORTAL',
  outcome              VARCHAR(30) NOT NULL, -- VERIFIED | NOT_FOUND | INVALID
  verifier_ip          VARCHAR(64),
  verifier_user_id     UUID REFERENCES platform_user(id),
  verified_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_verif_log_guarantee ON beneficiary_verification_log(guarantee_id, verified_at DESC);

CREATE TABLE IF NOT EXISTS dispute (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_number         VARCHAR(40) UNIQUE NOT NULL,
  guarantee_id        UUID NOT NULL REFERENCES guarantee(id),
  claim_id            UUID REFERENCES claim(id),
  institution_id      UUID REFERENCES institution(id),
  opened_by_user_id   UUID NOT NULL REFERENCES platform_user(id),
  dispute_type        VARCHAR(60) NOT NULL,
  subject             VARCHAR(250) NOT NULL,
  description         VARCHAR(2000),
  status              VARCHAR(40) NOT NULL DEFAULT 'OPEN', -- OPEN | UNDER_REVIEW | DECISION_ISSUED | APPEALED | CLOSED
  priority            VARCHAR(20) NOT NULL DEFAULT 'NORMAL',
  assigned_to_user_id UUID REFERENCES platform_user(id),
  resolution_summary  VARCHAR(1000),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_dispute_guarantee ON dispute(guarantee_id);

CREATE TABLE IF NOT EXISTS document (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_institution_id UUID REFERENCES institution(id),
  entity_type          VARCHAR(40) NOT NULL, -- APPLICATION | GUARANTEE | CLAIM | DISPUTE | ONBOARDING
  entity_id            UUID NOT NULL,
  category             VARCHAR(60) NOT NULL,
  original_filename    VARCHAR(260) NOT NULL,
  storage_key          VARCHAR(300) UNIQUE NOT NULL,
  mime_type            VARCHAR(120) NOT NULL,
  size_bytes           BIGINT NOT NULL,
  sha256_hash          VARCHAR(64) NOT NULL,
  version_no           INT NOT NULL DEFAULT 1,
  parent_document_id   UUID REFERENCES document(id),
  uploaded_by_user_id  UUID NOT NULL REFERENCES platform_user(id),
  classification       VARCHAR(30) NOT NULL DEFAULT 'CONFIDENTIAL',
  scan_status          VARCHAR(30) NOT NULL DEFAULT 'VERIFIED',
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_document_entity ON document(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS ix_document_inst ON document(owner_institution_id);

CREATE TABLE IF NOT EXISTS dispute_evidence (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dispute_id           UUID NOT NULL REFERENCES dispute(id) ON DELETE CASCADE,
  document_id          UUID REFERENCES document(id),
  submitted_by_user_id UUID NOT NULL REFERENCES platform_user(id),
  category             VARCHAR(60) NOT NULL,
  title                VARCHAR(200) NOT NULL,
  description          VARCHAR(1000),
  integrity_hash       VARCHAR(64) NOT NULL,
  version_no           INT NOT NULL DEFAULT 1,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS dispute_message (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dispute_id      UUID NOT NULL REFERENCES dispute(id) ON DELETE CASCADE,
  sender_user_id  UUID NOT NULL REFERENCES platform_user(id),
  message         VARCHAR(2000) NOT NULL,
  confidentiality VARCHAR(30) NOT NULL DEFAULT 'PARTIES',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS dispute_decision (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dispute_id             UUID NOT NULL REFERENCES dispute(id) ON DELETE CASCADE,
  decision               VARCHAR(60) NOT NULL,
  reason                 VARCHAR(1500) NOT NULL,
  outcome                VARCHAR(200),
  is_appeal              BOOLEAN NOT NULL DEFAULT FALSE,
  supersedes_decision_id UUID REFERENCES dispute_decision(id),
  decided_by_user_id     UUID NOT NULL REFERENCES platform_user(id),
  is_final               BOOLEAN NOT NULL DEFAULT FALSE,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);
