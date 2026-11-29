-- ---------------------------------------------------------------------------
-- V11: append-only, tamper-evident audit trail and case timelines
-- (SRS 4.1, 7.9, 9.6).
-- ---------------------------------------------------------------------------

CREATE TABLE audit_event (
  id                 UUID PRIMARY KEY,
  sequence_no        BIGINT       NOT NULL,
  actor_id           VARCHAR(160),
  actor_email        VARCHAR(254),
  actor_roles        VARCHAR(400),
  actor_kind         VARCHAR(20)  NOT NULL,
  institution_id     UUID,
  action             VARCHAR(120) NOT NULL,
  object_type        VARCHAR(80)  NOT NULL,
  object_id          VARCHAR(64),
  object_reference   VARCHAR(80),
  object_version     VARCHAR(32),
  outcome            VARCHAR(20)  NOT NULL,
  reason_code        VARCHAR(80),
  rule_version       VARCHAR(80),
  before_reference   VARCHAR(512),
  after_reference    VARCHAR(512),
  source_ip          VARCHAR(64),
  user_agent         VARCHAR(256),
  occurred_at        TIMESTAMPTZ  NOT NULL,
  previous_hash      VARCHAR(64)  NOT NULL,
  entry_hash         VARCHAR(64)  NOT NULL,
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  correlation_id     VARCHAR(64),
  CONSTRAINT ux_audit_sequence UNIQUE (sequence_no),
  CONSTRAINT ck_audit_outcome CHECK (outcome IN ('SUCCESS','FAILURE','DENIED','PENDING')),
  CONSTRAINT ck_audit_actor_kind CHECK (actor_kind IN
      ('USER','SERVICE','SCHEDULED_JOB','EXTERNAL_SYSTEM','PUBLIC'))
);
CREATE INDEX ix_audit_event_object ON audit_event(object_type, object_id);
CREATE INDEX ix_audit_event_institution ON audit_event(institution_id);
CREATE INDEX ix_audit_event_actor ON audit_event(actor_id);
CREATE INDEX ix_audit_event_action ON audit_event(action);
CREATE INDEX ix_audit_event_occurred ON audit_event(occurred_at);
CREATE INDEX ix_audit_event_correlation ON audit_event(correlation_id);

-- Audit history may never be amended or deleted, even by a privileged operator
-- with direct database access (SRS 9.6, AC07).
CREATE TRIGGER trg_audit_event_immutable BEFORE UPDATE OR DELETE ON audit_event
  FOR EACH ROW EXECUTE FUNCTION ngep_reject_immutable_change();

CREATE TABLE case_event (
  id                UUID PRIMARY KEY,
  object_type       VARCHAR(60)  NOT NULL,
  object_id         VARCHAR(64)  NOT NULL,
  object_reference  VARCHAR(80),
  institution_id    UUID,
  event_type        VARCHAR(80)  NOT NULL,
  title             VARCHAR(200) NOT NULL,
  description       VARCHAR(1000),
  actor_id          VARCHAR(160),
  actor_label       VARCHAR(200),
  from_status       VARCHAR(40),
  to_status         VARCHAR(40),
  occurred_at       TIMESTAMPTZ  NOT NULL,
  tone              VARCHAR(20),
  row_version       BIGINT       NOT NULL DEFAULT 0,
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_by        VARCHAR(120),
  updated_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_by        VARCHAR(120),
  correlation_id    VARCHAR(64)
);
CREATE INDEX ix_case_event_object ON case_event(object_type, object_id);
CREATE INDEX ix_case_event_reference ON case_event(object_reference);
CREATE INDEX ix_case_event_institution ON case_event(institution_id);
CREATE TRIGGER trg_case_event_touch BEFORE INSERT ON case_event
  FOR EACH ROW EXECUTE FUNCTION ngep_touch_audit();