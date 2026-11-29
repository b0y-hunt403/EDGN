-- ---------------------------------------------------------------------------
-- V10: guarantee-linked dispute cases (SRS 4.20, 7.1.2).
-- A dispute records a case; it never mutates the linked guarantee, claim or
-- settlement records.
-- ---------------------------------------------------------------------------

CREATE TABLE dispute_case (
  id                       UUID PRIMARY KEY,
  case_number              VARCHAR(40)  NOT NULL,
  institution_id           UUID         NOT NULL REFERENCES institution(id),
  case_type                VARCHAR(60)  NOT NULL,
  subject                  VARCHAR(300) NOT NULL,
  description              VARCHAR(4000),
  guarantee_id             UUID         REFERENCES guarantee(id),
  guarantee_reference      VARCHAR(60),
  claim_reference          VARCHAR(60),
  contract_reference       VARCHAR(120),
  procurement_reference    VARCHAR(120),
  applicant_name           VARCHAR(250),
  beneficiary_name         VARCHAR(250),
  counterparty_institution_id UUID      REFERENCES institution(id),
  status                   VARCHAR(30)  NOT NULL DEFAULT 'SUBMITTED',
  priority                 VARCHAR(20)  NOT NULL DEFAULT 'NORMAL',
  initiated_by             VARCHAR(160),
  assigned_user_id         VARCHAR(160),
  sla_due_at               TIMESTAMPTZ,
  opened_at                TIMESTAMPTZ  NOT NULL DEFAULT now(),
  closed_at                TIMESTAMPTZ,
  guarantee_amount         NUMERIC(19,4),
  claimed_amount           NUMERIC(19,4),
  settled_amount           NUMERIC(19,4),
  rejected_amount          NUMERIC(19,4),
  outstanding_amount       NUMERIC(19,4),
  decision_reference       VARCHAR(160),
  evidence_count           INTEGER      NOT NULL DEFAULT 0,
  row_version              BIGINT       NOT NULL DEFAULT 0,
  created_at               TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_by               VARCHAR(120),
  updated_at               TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_by               VARCHAR(120),
  correlation_id           VARCHAR(64),
  CONSTRAINT ux_dispute_case_reference UNIQUE (case_number),
  CONSTRAINT ck_dispute_status CHECK (status IN (
      'SUBMITTED','ACKNOWLEDGED','UNDER_REVIEW','INFORMATION_REQUESTED','RESPONSE_SUBMITTED',
      'INVESTIGATION','MEDIATION','DECISION_PENDING','RESOLVED','REJECTED','APPEALED',
      'FINAL_DECISION','CLOSED'))
);
CREATE INDEX ix_dispute_institution ON dispute_case(institution_id);
CREATE INDEX ix_dispute_guarantee ON dispute_case(guarantee_id);
CREATE INDEX ix_dispute_status ON dispute_case(status);
CREATE TRIGGER trg_dispute_touch BEFORE INSERT ON dispute_case
  FOR EACH ROW EXECUTE FUNCTION ngep_touch_audit();

CREATE TABLE dispute_decision (
  id                       UUID PRIMARY KEY,
  dispute_case_id          UUID         NOT NULL REFERENCES dispute_case(id),
  institution_id           UUID         NOT NULL REFERENCES institution(id),
  case_number              VARCHAR(40)  NOT NULL,
  decision                 VARCHAR(60)  NOT NULL,
  reason                   VARCHAR(2000) NOT NULL,
  applicable_policy        VARCHAR(250),
  responsible_party        VARCHAR(250),
  required_action          VARCHAR(1000),
  amount_affected          NUMERIC(19,4),
  decided_by               VARCHAR(160)  NOT NULL,
  decided_at               TIMESTAMPTZ  NOT NULL,
  is_final                 BOOLEAN      NOT NULL DEFAULT FALSE,
  supersedes_decision_id   UUID         REFERENCES dispute_decision(id),
  evidence_reference       VARCHAR(250),
  created_at               TIMESTAMPTZ  NOT NULL DEFAULT now(),
  correlation_id           VARCHAR(64)
);
CREATE INDEX ix_dispute_decision_case ON dispute_decision(dispute_case_id);
CREATE INDEX ix_dispute_decision_institution ON dispute_decision(institution_id);
CREATE TRIGGER trg_dispute_decision_immutable BEFORE UPDATE OR DELETE ON dispute_decision
  FOR EACH ROW EXECUTE FUNCTION ngep_reject_immutable_change();

-- The initiator of a dispute may never decide it (SRS 9.6.1, AC04).
CREATE OR REPLACE FUNCTION ngep_enforce_dispute_sod() RETURNS TRIGGER AS $$
DECLARE
  initiator VARCHAR(160);
BEGIN
  SELECT initiated_by INTO initiator FROM dispute_case WHERE id = NEW.dispute_case_id;
  IF initiator IS NOT NULL AND initiator = NEW.decided_by THEN
    RAISE EXCEPTION 'Separation of duties violation: the party who opened dispute % may not decide it',
      NEW.case_number;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_dispute_decision_sod BEFORE INSERT ON dispute_decision
  FOR EACH ROW EXECUTE FUNCTION ngep_enforce_dispute_sod();