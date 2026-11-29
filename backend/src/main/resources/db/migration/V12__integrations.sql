-- ---------------------------------------------------------------------------
-- V12: integration reliability - idempotency records, transactional outbox,
-- integration transactions, exceptions and reconciliation cases
-- (SRS 8.4, 11.1, 11.4-11.9, AC10).
-- ---------------------------------------------------------------------------

CREATE TABLE idempotency_record (
  id                 UUID PRIMARY KEY,
  institution_id     UUID         NOT NULL,
  operation          VARCHAR(120) NOT NULL,
  idempotency_key    VARCHAR(160) NOT NULL,
  payload_hash       VARCHAR(64)  NOT NULL,
  state              VARCHAR(20)  NOT NULL DEFAULT 'IN_PROGRESS',
  response_status    INTEGER,
  response_body      TEXT,
  resource_reference VARCHAR(80),
  completed_at       TIMESTAMPTZ,
  row_version        BIGINT       NOT NULL DEFAULT 0,
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_by         VARCHAR(120),
  updated_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_by         VARCHAR(120),
  correlation_id     VARCHAR(64),
  CONSTRAINT ux_idempotency_scope UNIQUE (institution_id, operation, idempotency_key),
  CONSTRAINT ck_idempotency_state CHECK (state IN ('IN_PROGRESS','COMPLETED','FAILED'))
);
CREATE INDEX ix_idempotency_created ON idempotency_record(created_at);
CREATE TRIGGER trg_idempotency_touch BEFORE INSERT ON idempotency_record
  FOR EACH ROW EXECUTE FUNCTION ngep_touch_audit();

CREATE TABLE outbox_event (
  id                UUID PRIMARY KEY,
  aggregate_type    VARCHAR(60)  NOT NULL,
  aggregate_id      VARCHAR(64)  NOT NULL,
  aggregate_reference VARCHAR(80),
  institution_id    UUID,
  event_type        VARCHAR(120) NOT NULL,
  event_version     INTEGER      NOT NULL DEFAULT 1,
  payload           JSONB        NOT NULL DEFAULT '{}'::jsonb,
  correlation_id    VARCHAR(64),
  occurred_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
  published_at      TIMESTAMPTZ,
  attempts          INTEGER      NOT NULL DEFAULT 0,
  last_error        VARCHAR(1000),
  row_version       BIGINT       NOT NULL DEFAULT 0,
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_by        VARCHAR(120),
  updated_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_by        VARCHAR(120)
);
CREATE INDEX ix_outbox_unpublished ON outbox_event(published_at) WHERE published_at IS NULL;
CREATE TRIGGER trg_outbox_touch BEFORE INSERT ON outbox_event
  FOR EACH ROW EXECUTE FUNCTION ngep_touch_audit();

CREATE TABLE integration_transaction (
  id                  UUID PRIMARY KEY,
  institution_id      UUID,
  adapter_code        VARCHAR(60)  NOT NULL,
  direction           VARCHAR(20)  NOT NULL,
  operation           VARCHAR(120) NOT NULL,
  idempotency_key     VARCHAR(160),
  external_event_id   VARCHAR(160),
  external_reference  VARCHAR(160),
  state               VARCHAR(30)  NOT NULL DEFAULT 'PENDING',
  attempts            INTEGER      NOT NULL DEFAULT 0,
  outcome             VARCHAR(30),
  sanitized_request   TEXT,
  sanitized_response  TEXT,
  error_code          VARCHAR(80),
  error_message       VARCHAR(1000),
  correlation_id      VARCHAR(64),
  occurred_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  completed_at        TIMESTAMPTZ,
  row_version         BIGINT       NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_by          VARCHAR(120),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_by          VARCHAR(120)
);
CREATE INDEX ix_integration_tx_institution ON integration_transaction(institution_id);
CREATE INDEX ix_integration_tx_state ON integration_transaction(state);
-- Duplicate inbound events from the same partner are suppressed here (SRS 6.9).
CREATE UNIQUE INDEX ux_integration_event_id
  ON integration_transaction(adapter_code, external_event_id)
  WHERE external_event_id IS NOT NULL;
CREATE TRIGGER trg_integration_tx_touch BEFORE INSERT ON integration_transaction
  FOR EACH ROW EXECUTE FUNCTION ngep_touch_audit();

CREATE TABLE exception_case (
  id                   UUID PRIMARY KEY,
  reference            VARCHAR(60)  NOT NULL,
  institution_id       UUID,
  integration_tx_id    UUID         REFERENCES integration_transaction(id),
  category             VARCHAR(60)  NOT NULL,
  severity             VARCHAR(20)  NOT NULL DEFAULT 'MEDIUM',
  state                VARCHAR(20)  NOT NULL DEFAULT 'OPEN',
  summary              VARCHAR(500) NOT NULL,
  detail               VARCHAR(2000),
  assigned_institution_id UUID      REFERENCES institution(id),
  assigned_user_id     VARCHAR(160),
  resolution           VARCHAR(2000),
  due_at               TIMESTAMPTZ,
  resolved_at          TIMESTAMPTZ,
  resolved_by          VARCHAR(160),
  row_version          BIGINT       NOT NULL DEFAULT 0,
  created_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_by           VARCHAR(120),
  updated_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_by           VARCHAR(120),
  correlation_id       VARCHAR(64)
);
CREATE INDEX ix_exception_institution ON exception_case(institution_id);
CREATE INDEX ix_exception_state ON exception_case(state);
CREATE TRIGGER trg_exception_touch BEFORE INSERT ON exception_case
  FOR EACH ROW EXECUTE FUNCTION ngep_touch_audit();