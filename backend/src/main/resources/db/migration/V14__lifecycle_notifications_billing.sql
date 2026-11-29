-- ---------------------------------------------------------------------------
-- V14: lifecycle requests (amendment/extension/release), notifications and
-- platform billing ledgers (SRS 4.8, 4.10, 4.11, 4.12).
--
-- Platform revenue, issuer commissions, guarantee face value and claim payments
-- are held in separate ledgers and never conflated (SRS 4.11).
-- ---------------------------------------------------------------------------

CREATE TABLE lifecycle_request (
  id                       UUID PRIMARY KEY,
  reference                VARCHAR(60)  NOT NULL,
  institution_id           UUID         NOT NULL REFERENCES institution(id),
  request_type             VARCHAR(30)  NOT NULL,
  object_type              VARCHAR(60)  NOT NULL DEFAULT 'GUARANTEE',
  object_id                UUID         NOT NULL,
  object_reference         VARCHAR(80),
  requested_by             VARCHAR(160)  NOT NULL,
  requester_institution_id UUID         REFERENCES institution(id),
  reason                   VARCHAR(1000) NOT NULL,
  requested_expiry_date    DATE,
  requested_amount         NUMERIC(19,4),
  currency                 VARCHAR(3),
  consent_evidence_reference VARCHAR(250),
  status                   VARCHAR(30)  NOT NULL DEFAULT 'REQUESTED',
  decision                 VARCHAR(30),
  decision_reason          VARCHAR(1000),
  decided_by               VARCHAR(160),
  decided_at               TIMESTAMPTZ,
  due_at                   TIMESTAMPTZ,
  correlation_id           VARCHAR(64),
  row_version              BIGINT       NOT NULL DEFAULT 0,
  created_at               TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_by               VARCHAR(120),
  updated_at               TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_by               VARCHAR(120),
  CONSTRAINT ux_lifecycle_reference UNIQUE (reference),
  CONSTRAINT ck_lifecycle_type CHECK (request_type IN
      ('AMENDMENT','EXTENSION','REDUCTION','RELEASE','CANCELLATION')),
  CONSTRAINT ck_lifecycle_status CHECK (status IN
      ('REQUESTED','UNDER_REVIEW','APPROVED','REJECTED','WITHDRAWN','EXPIRED'))
);
CREATE INDEX ix_lifecycle_request_object ON lifecycle_request(object_id, request_type);
CREATE INDEX ix_lifecycle_request_institution ON lifecycle_request(institution_id);
CREATE TRIGGER trg_lifecycle_request_touch BEFORE INSERT ON lifecycle_request
  FOR EACH ROW EXECUTE FUNCTION ngep_touch_audit();

CREATE TABLE notification (
  id                 UUID PRIMARY KEY,
  institution_id     UUID,
  recipient_user_id  VARCHAR(160)  NOT NULL,
  recipient_role     VARCHAR(60),
  channel            VARCHAR(20)   NOT NULL DEFAULT 'IN_APP',
  category           VARCHAR(60)  NOT NULL,
  title              VARCHAR(200) NOT NULL,
  body               VARCHAR(1000) NOT NULL,
  object_type        VARCHAR(60),
  object_id          VARCHAR(64),
  object_reference   VARCHAR(80),
  delivery_state     VARCHAR(20)  NOT NULL DEFAULT 'PENDING',
  attempts           INTEGER      NOT NULL DEFAULT 0,
  last_error         VARCHAR(500),
  delivered_at       TIMESTAMPTZ,
  read_at            TIMESTAMPTZ,
  correlation_id     VARCHAR(64),
  row_version        BIGINT       NOT NULL DEFAULT 0,
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_by         VARCHAR(120),
  updated_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_by         VARCHAR(120),
  CONSTRAINT ck_notification_channel CHECK (channel IN ('IN_APP','EMAIL','SMS','WEBHOOK')),
  CONSTRAINT ck_notification_state CHECK (delivery_state IN
      ('PENDING','SENT','DELIVERED','FAILED','DEAD_LETTER'))
);
CREATE INDEX ix_notification_recipient ON notification(recipient_user_id, created_at DESC);
CREATE INDEX ix_notification_institution ON notification(institution_id);
CREATE TRIGGER trg_notification_touch BEFORE INSERT ON notification
  FOR EACH ROW EXECUTE FUNCTION ngep_touch_audit();

CREATE TABLE platform_ledger_entry (
  id                  UUID PRIMARY KEY,
  institution_id      UUID         NOT NULL REFERENCES institution(id),
  entry_type          VARCHAR(40)  NOT NULL,
  ledger              VARCHAR(40)  NOT NULL,
  amount              NUMERIC(19,4) NOT NULL,
  currency            VARCHAR(3)   NOT NULL,
  invoice_reference   VARCHAR(80),
  calculation_version VARCHAR(80),
  object_reference    VARCHAR(80),
  description         VARCHAR(500),
  status              VARCHAR(20)  NOT NULL DEFAULT 'ACCRUED',
  occurred_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  correlation_id      VARCHAR(64),
  row_version         BIGINT       NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_by          VARCHAR(120),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_by          VARCHAR(120),
  CONSTRAINT ck_platform_ledger CHECK (ledger IN
      ('PLATFORM_REVENUE','ISSUER_COMMISSION','GUARANTEE_FACE_VALUE','CLAIM_PAYMENT')),
  CONSTRAINT ck_platform_ledger_entry_type CHECK (entry_type IN
      ('SUBSCRIPTION','TRANSACTION','INTEGRATION','ADJUSTMENT','CREDIT_NOTE','REVERSAL'))
);
CREATE INDEX ix_platform_ledger_institution ON platform_ledger_entry(institution_id, ledger);
CREATE INDEX ix_platform_ledger_invoice ON platform_ledger_entry(invoice_reference);
CREATE TRIGGER trg_platform_ledger_touch BEFORE INSERT ON platform_ledger_entry
  FOR EACH ROW EXECUTE FUNCTION ngep_touch_audit();