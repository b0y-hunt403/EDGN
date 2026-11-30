-- Migration 003: Guarantee Products (12 SRS Types), Applications, Reviews, Issuer Decisions & Collateral

CREATE TABLE IF NOT EXISTS guarantee_product (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code                   VARCHAR(60) UNIQUE NOT NULL,
  name                   VARCHAR(160) NOT NULL,
  category               VARCHAR(80) NOT NULL,
  description            VARCHAR(600),
  arrangement_type       VARCHAR(30) NOT NULL DEFAULT 'DIRECT', -- DIRECT | INDIRECT | COUNTER
  default_currency       VARCHAR(3) NOT NULL DEFAULT 'ETB',
  required_documents     TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  lifecycle_capabilities TEXT[] NOT NULL DEFAULT ARRAY['AMENDMENT','EXTENSION','CLAIM','RELEASE']::TEXT[],
  status                 VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS product_rule_version (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id            UUID NOT NULL REFERENCES guarantee_product(id) ON DELETE CASCADE,
  version_no            INT NOT NULL,
  legal_source          VARCHAR(200),
  effective_from        DATE NOT NULL,
  effective_to          DATE,
  min_amount            NUMERIC(18,2),
  max_amount            NUMERIC(18,2),
  min_validity_days     INT DEFAULT 1,
  max_validity_days     INT DEFAULT 1825,
  rule_payload          JSONB NOT NULL DEFAULT '{}'::jsonb,
  status                VARCHAR(30) NOT NULL DEFAULT 'PUBLISHED',
  approved_by_user_id   UUID REFERENCES platform_user(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (product_id, version_no)
);

CREATE TABLE IF NOT EXISTS institution_product_activation (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institution(id) ON DELETE CASCADE,
  product_id     UUID NOT NULL REFERENCES guarantee_product(id) ON DELETE CASCADE,
  eligible       BOOLEAN NOT NULL DEFAULT TRUE,
  active         BOOLEAN NOT NULL DEFAULT TRUE,
  approved_by    UUID REFERENCES platform_user(id),
  reason         VARCHAR(400),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (institution_id, product_id)
);

CREATE TABLE IF NOT EXISTS guarantee_application (
  id                         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference                  VARCHAR(40) UNIQUE NOT NULL,
  product_id                 UUID REFERENCES guarantee_product(id),
  product_code               VARCHAR(60),
  rule_version_id            UUID REFERENCES product_rule_version(id),
  applicant_name             VARCHAR(250) NOT NULL,
  applicant_institution_id   UUID REFERENCES institution(id),
  beneficiary_name           VARCHAR(250) NOT NULL,
  beneficiary_institution_id UUID REFERENCES institution(id),
  issuer_name                VARCHAR(250) NOT NULL,
  issuer_institution_id      UUID REFERENCES institution(id),
  guarantee_type             VARCHAR(80) NOT NULL,
  amount                     NUMERIC(18,2) NOT NULL,
  currency                   VARCHAR(3) NOT NULL DEFAULT 'ETB',
  contract_reference         VARCHAR(120),
  contract_title             VARCHAR(250),
  tender_reference           VARCHAR(120),
  procurement_reference      VARCHAR(120),
  tender_value               NUMERIC(18,2),
  effective_date             DATE,
  expiry_date                DATE,
  purpose                    VARCHAR(1000),
  branch                     VARCHAR(120),
  decision_note              VARCHAR(500),
  status                     VARCHAR(40) NOT NULL DEFAULT 'DRAFT',
  collateral_status          VARCHAR(40) NOT NULL DEFAULT 'PENDING',
  collateral_amount          NUMERIC(18,2),
  risk_level                 VARCHAR(20) NOT NULL DEFAULT 'LOW',
  maker_user_id              UUID REFERENCES platform_user(id),
  checker_user_id            UUID REFERENCES platform_user(id),
  approver_user_id           UUID REFERENCES platform_user(id),
  submitted_by               UUID REFERENCES platform_user(id),
  submitted_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                 TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS product_id UUID REFERENCES guarantee_product(id);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS product_code VARCHAR(60);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS rule_version_id UUID REFERENCES product_rule_version(id);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS beneficiary_institution_id UUID REFERENCES institution(id);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS tender_reference VARCHAR(120);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS procurement_reference VARCHAR(120);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS branch VARCHAR(120);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS decision_note VARCHAR(500);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS collateral_status VARCHAR(40) NOT NULL DEFAULT 'PENDING';
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS collateral_amount NUMERIC(18,2);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS risk_level VARCHAR(20) NOT NULL DEFAULT 'LOW';
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS maker_user_id UUID REFERENCES platform_user(id);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS checker_user_id UUID REFERENCES platform_user(id);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS approver_user_id UUID REFERENCES platform_user(id);
CREATE INDEX IF NOT EXISTS ix_application_applicant ON guarantee_application(applicant_institution_id);
CREATE INDEX IF NOT EXISTS ix_application_issuer ON guarantee_application(issuer_institution_id);
CREATE INDEX IF NOT EXISTS ix_application_beneficiary ON guarantee_application(beneficiary_institution_id);
CREATE INDEX IF NOT EXISTS ix_application_status ON guarantee_application(status);

CREATE TABLE IF NOT EXISTS application_review (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id   UUID NOT NULL REFERENCES guarantee_application(id) ON DELETE CASCADE,
  institution_id   UUID NOT NULL REFERENCES institution(id),
  stage            VARCHAR(30) NOT NULL, -- MAKER | CHECKER | APPROVER | SIGNATORY
  reviewer_user_id UUID NOT NULL REFERENCES platform_user(id),
  decision         VARCHAR(40) NOT NULL, -- STARTED | VERIFIED | RETURNED | INFO_REQUESTED | FORWARDED | APPROVED | REJECTED
  comments         VARCHAR(1000),
  checklist_json   JSONB NOT NULL DEFAULT '{}'::jsonb,
  correlation_id   VARCHAR(80),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_app_review_app ON application_review(application_id, created_at DESC);

CREATE TABLE IF NOT EXISTS issuer_decision (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id     UUID NOT NULL REFERENCES guarantee_application(id) ON DELETE CASCADE,
  institution_id     UUID NOT NULL REFERENCES institution(id),
  decision           VARCHAR(30) NOT NULL, -- APPROVED | REJECTED | RETURNED
  decided_by_user_id UUID NOT NULL REFERENCES platform_user(id),
  decision_reference VARCHAR(80) UNIQUE NOT NULL,
  approved_amount    NUMERIC(18,2),
  currency           VARCHAR(3) NOT NULL DEFAULT 'ETB',
  conditions         VARCHAR(1000),
  reason             VARCHAR(1000) NOT NULL,
  rule_version       VARCHAR(60),
  decided_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_issuer_decision_app ON issuer_decision(application_id);

CREATE TABLE IF NOT EXISTS collateral_record (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id   UUID NOT NULL REFERENCES guarantee_application(id) ON DELETE CASCADE,
  institution_id   UUID NOT NULL REFERENCES institution(id),
  collateral_type  VARCHAR(60) NOT NULL DEFAULT 'CASH_MARGIN',
  required_amount  NUMERIC(18,2) NOT NULL,
  confirmed_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  currency         VARCHAR(3) NOT NULL DEFAULT 'ETB',
  bank_reference   VARCHAR(80),
  status           VARCHAR(30) NOT NULL DEFAULT 'PENDING',
  confirmed_by     UUID REFERENCES platform_user(id),
  confirmed_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
