-- ---------------------------------------------------------------------------
-- V9: claims and issuer payment-status exchange (SRS 4.9, 10.6, 11.8).
-- NGELP records the demand and the issuer-reported status; it never executes payment.
-- ---------------------------------------------------------------------------

CREATE TABLE claim (
  id                      UUID PRIMARY KEY,
  reference               VARCHAR(60)  NOT NULL,
  institution_id          UUID         NOT NULL REFERENCES institution(id),
  guarantee_id            UUID         NOT NULL REFERENCES guarantee(id),
  guarantee_reference     VARCHAR(60)  NOT NULL,
  guarantee_version_number INTEGER     NOT NULL,
  issuer_institution_id   UUID         NOT NULL REFERENCES institution(id),
  beneficiary_name        VARCHAR(250) NOT NULL,
  applicant_name          VARCHAR(250),
  amount                  NUMERIC(19,4) NOT NULL,
  currency                VARCHAR(3)   NOT NULL,
  reason                  VARCHAR(2000) NOT NULL,
  partial                 BOOLEAN      NOT NULL DEFAULT FALSE,
  presentation_deadline   TIMESTAMPTZ,
  presented_at            TIMESTAMPTZ,
  status                  VARCHAR(30)  NOT NULL DEFAULT 'SUBMITTED',
  assigned_user_id        VARCHAR(160),
  due_at                  TIMESTAMPTZ,
  decision                VARCHAR(40),
  decision_reason         VARCHAR(2000),
  decided_at              TIMESTAMPTZ,
  decided_by              VARCHAR(160),
  approved_amount         NUMERIC(19,4),
  rejected_amount         NUMERIC(19,4),
  payment_reference       VARCHAR(160),
  payment_status          VARCHAR(30),
  settled_amount          NUMERIC(19,4),
  settlement_status_date  TIMESTAMPTZ,
  exception_reason        VARCHAR(1000),
  row_version             BIGINT       NOT NULL DEFAULT 0,
  created_at              TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_by              VARCHAR(120),
  updated_at              TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_by              VARCHAR(120),
  correlation_id          VARCHAR(64),
  CONSTRAINT ux_claim_reference UNIQUE (reference),
  CONSTRAINT ck_claim_amount_positive CHECK (amount > 0),
  CONSTRAINT ck_claim_status CHECK (status IN (
      'SUBMITTED','ACKNOWLEDGED','UNDER_REVIEW','INFORMATION_REQUESTED','APPROVED',
      'PARTIALLY_APPROVED','REJECTED','PAYMENT_PENDING','PARTIALLY_SETTLED','SETTLED',
      'WITHDRAWN','EXCEPTION'))
);
CREATE INDEX ix_claim_beneficiary ON claim(institution_id);
CREATE INDEX ix_claim_guarantee ON claim(guarantee_id);
CREATE INDEX ix_claim_issuer ON claim(issuer_institution_id);
CREATE INDEX ix_claim_status ON claim(status);
CREATE TRIGGER trg_claim_touch BEFORE INSERT ON claim
  FOR EACH ROW EXECUTE FUNCTION ngep_touch_audit();