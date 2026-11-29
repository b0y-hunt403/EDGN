-- ---------------------------------------------------------------------------
-- V6: maker-checker-approver tasks (SRS 3.7, 10.9, AC04).
-- ---------------------------------------------------------------------------

CREATE TABLE approval_task (
  id                       UUID PRIMARY KEY,
  reference                VARCHAR(60)  NOT NULL,
  institution_id           UUID         NOT NULL REFERENCES institution(id),
  task_type                VARCHAR(40)  NOT NULL,
  stage                    VARCHAR(20)  NOT NULL,
  status                   VARCHAR(20)  NOT NULL DEFAULT 'PENDING',
  object_type              VARCHAR(60)  NOT NULL,
  object_id                VARCHAR(64)  NOT NULL,
  object_reference         VARCHAR(80),
  prepared_by_user_id      VARCHAR(160),
  prepared_by_platform_user_id UUID,
  assigned_user_id         VARCHAR(160),
  required_role            VARCHAR(60),
  amount                   NUMERIC(19,4),
  currency                 VARCHAR(3),
  rule_version             VARCHAR(80),
  due_at                   TIMESTAMPTZ,
  decided_by_user_id       VARCHAR(160),
  decided_at               TIMESTAMPTZ,
  decision                 VARCHAR(30),
  decision_reason          VARCHAR(1000),
  previous_task_id         UUID,
  row_version              BIGINT       NOT NULL DEFAULT 0,
  created_at               TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_by               VARCHAR(120),
  updated_at               TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_by               VARCHAR(120),
  correlation_id           VARCHAR(64),
  CONSTRAINT ux_approval_reference UNIQUE (reference),
  CONSTRAINT ck_approval_stage CHECK (stage IN ('MAKER','CHECKER','APPROVER')),
  CONSTRAINT ck_approval_status CHECK (status IN
      ('PENDING','IN_PROGRESS','APPROVED','REJECTED','RETURNED','CANCELLED')),
  CONSTRAINT ck_approval_task_type CHECK (task_type IN (
      'APPLICATION_REVIEW','GUARANTEE_ISSUANCE','GUARANTEE_AMENDMENT','GUARANTEE_EXTENSION',
      'GUARANTEE_RELEASE','CLAIM_DECISION','DISPUTE_DECISION','PRODUCT_VERSION_PUBLICATION',
      'INSTITUTION_ONBOARDING','INSTITUTION_PRODUCT_ACTIVATION','ADMIN_CONFIGURATION'))
);
CREATE INDEX ix_approval_task_institution ON approval_task(institution_id);
CREATE INDEX ix_approval_task_object ON approval_task(object_type, object_id);
CREATE INDEX ix_approval_task_status ON approval_task(status);
CREATE INDEX ix_approval_task_stage ON approval_task(stage);
CREATE INDEX ix_approval_task_assigned ON approval_task(assigned_user_id);

CREATE TRIGGER trg_approval_task_touch BEFORE INSERT ON approval_task
  FOR EACH ROW EXECUTE FUNCTION ngep_touch_audit();

-- Database-level separation of duties: the preparer of a task can never decide it.
CREATE OR REPLACE FUNCTION ngep_enforce_separation_of_duties() RETURNS TRIGGER AS $$
BEGIN
  IF OLD.decision IS NOT NULL THEN
    RAISE EXCEPTION 'Approval task % has already been decided and is immutable', OLD.reference;
  END IF;
  IF OLD.prepared_by_user_id IS NOT NULL AND NEW.decided_by_user_id = OLD.prepared_by_user_id THEN
    RAISE EXCEPTION 'Separation of duties violation: preparer may not decide task %', OLD.reference;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_approval_task_sod BEFORE UPDATE ON approval_task
  FOR EACH ROW EXECUTE FUNCTION ngep_enforce_separation_of_duties();