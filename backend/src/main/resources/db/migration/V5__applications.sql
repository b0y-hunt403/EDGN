-- ---------------------------------------------------------------------------
-- V5: guarantee applications. Tenant ownership is the applicant organization;
-- the responsible issuer and the beneficiary are recorded separately so that
-- party-based authorization can be enforced (SRS 4.4, 9.3).
-- ---------------------------------------------------------------------------

CREATE TABLE guarantee_application (
  id                              UUID PRIMARY KEY,
  reference                       VARCHAR(60)  NOT NULL,
  institution_id                  UUID         NOT NULL REFERENCES institution(id),
  applicant_name                  VARCHAR(250) NOT NULL,
  applicant_registration_number   VARCHAR(80),
  beneficiary_institution_id      UUID         REFERENCES institution(id),
  beneficiary_name                VARCHAR(250) NOT NULL,
  beneficiary_registration_number VARCHAR(80),
  beneficiary_contact_name        VARCHAR(200),
  beneficiary_contact_email       VARCHAR(254),
  issuer_institution_id           UUID         NOT NULL REFERENCES institution(id),
  issuer_branch_code              VARCHAR(60),
  product_id                      UUID         NOT NULL REFERENCES guarantee_product(id),
  product_code                    VARCHAR(60)  NOT NULL,
  product_version_id              UUID         NOT NULL REFERENCES guarantee_product_version(id),
  product_version_label           VARCHAR(20)  NOT NULL,
  guarantee_type                  VARCHAR(40)  NOT NULL,
  amount                          NUMERIC(19,4) NOT NULL,
  currency                        VARCHAR(3)   NOT NULL,
  contract_reference              VARCHAR(120),
  contract_title                  VARCHAR(300),
  contract_value                  NUMERIC(19,4),
  tender_reference                VARCHAR(120),
  procurement_reference           VARCHAR(120),
  purpose                         VARCHAR(1000),
  requested_effective_date        DATE         NOT NULL,
  requested_expiry_date           DATE         NOT NULL,
  status                          VARCHAR(30)  NOT NULL DEFAULT 'DRAFT',
  priority                        VARCHAR(20)  NOT NULL DEFAULT 'NORMAL',
  assigned_user_id                VARCHAR(160),
  submitted_at                    TIMESTAMPTZ,
  issuer_acknowledged_at          TIMESTAMPTZ,
  decided_at                      TIMESTAMPTZ,
  issuer_decision_reference       VARCHAR(160),
  decision_reason                 VARCHAR(1000),
  validation_outcome              JSONB,
  validation_rule_version         VARCHAR(80),
  sla_due_at                      TIMESTAMPTZ,
  external_reference              VARCHAR(160),
  eligibility_check_id            UUID,
  row_version                     BIGINT       NOT NULL DEFAULT 0,
  created_at                      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_by                      VARCHAR(120),
  updated_at                      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_by                      VARCHAR(120),
  correlation_id                  VARCHAR(64),
  CONSTRAINT ux_application_reference UNIQUE (reference),
  CONSTRAINT ck_application_amount_positive CHECK (amount > 0),
  CONSTRAINT ck_application_currency CHECK (currency ~ '^[A-Z]{3}$'),
  -- A draft may legitimately be incomplete; date consistency is enforced by the versioned
  -- application validation at submission, not by the storage layer.
  CONSTRAINT ck_application_dates CHECK (
      status IN ('DRAFT','RETURNED') OR requested_expiry_date > requested_effective_date),
  CONSTRAINT ck_application_status CHECK (status IN (
      'DRAFT','SUBMITTED','UNDER_REVIEW','INFORMATION_REQUESTED','RETURNED','RECOMMENDED',
      'APPROVED','REJECTED','WITHDRAWN','ISSUED','CLOSED'))
);
CREATE INDEX ix_application_institution ON guarantee_application(institution_id);
CREATE INDEX ix_application_issuer ON guarantee_application(issuer_institution_id);
CREATE INDEX ix_application_beneficiary ON guarantee_application(beneficiary_institution_id);
CREATE INDEX ix_application_status ON guarantee_application(status);
CREATE INDEX ix_application_submitted ON guarantee_application(submitted_at);

-- Configurable duplicate prevention across an issuer's open applications.
-- Duplicate prevention applies from the moment an application is actually submitted to an issuer;
-- several drafts may share a reference while the applicant is still editing.
CREATE UNIQUE INDEX ux_application_issuer_external_reference
  ON guarantee_application(issuer_institution_id, external_reference)
  WHERE external_reference IS NOT NULL
    AND status NOT IN ('DRAFT','RETURNED','REJECTED','WITHDRAWN','CLOSED');

CREATE TRIGGER trg_application_touch BEFORE INSERT ON guarantee_application
  FOR EACH ROW EXECUTE FUNCTION ngep_touch_audit();