-- Migration 005: Notifications, Integrations, Reconciliation, Billing/Fees, Idempotency

CREATE TABLE IF NOT EXISTS notification (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID REFERENCES platform_user(id) ON DELETE CASCADE,
  institution_id UUID REFERENCES institution(id) ON DELETE CASCADE,
  category       VARCHAR(30) NOT NULL DEFAULT 'workflow', -- workflow | security | expiry | integration
  title          VARCHAR(200) NOT NULL,
  message        VARCHAR(1000) NOT NULL,
  href           VARCHAR(300),
  entity_type    VARCHAR(60),
  entity_id      UUID,
  is_read        BOOLEAN NOT NULL DEFAULT FALSE,
  read_at        TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_notification_user ON notification(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_notification_inst ON notification(institution_id, created_at DESC);

CREATE TABLE IF NOT EXISTS integration_config (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id       UUID REFERENCES institution(id) ON DELETE CASCADE,
  adapter_type         VARCHAR(40) NOT NULL, -- BANK_CORE | INSURANCE | GUARANTEE_FUND | EGP | REGULATOR | IDENTITY | DIGITAL_SIGNATURE | PAYMENT
  provider_name        VARCHAR(160) NOT NULL,
  mode                 VARCHAR(30) NOT NULL DEFAULT 'NOT_CONFIGURED', -- NOT_CONFIGURED | SANDBOX | PRODUCTION
  endpoint_url         VARCHAR(400),
  auth_type            VARCHAR(40) NOT NULL DEFAULT 'OAUTH2_CLIENT_CREDENTIALS',
  timeout_ms           INT NOT NULL DEFAULT 10000,
  retry_max            INT NOT NULL DEFAULT 3,
  status               VARCHAR(30) NOT NULL DEFAULT 'NOT_CONFIGURED',
  last_health_check_at TIMESTAMPTZ,
  last_error           VARCHAR(500),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_int_config_inst ON integration_config(institution_id);

CREATE TABLE IF NOT EXISTS integration_event (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  integration_config_id UUID REFERENCES integration_config(id) ON DELETE SET NULL,
  institution_id        UUID REFERENCES institution(id),
  direction             VARCHAR(20) NOT NULL DEFAULT 'OUTBOUND', -- OUTBOUND | INBOUND
  event_type            VARCHAR(80) NOT NULL,
  correlation_id        VARCHAR(80),
  idempotency_key       VARCHAR(120),
  request_summary       JSONB NOT NULL DEFAULT '{}'::jsonb,
  response_summary      JSONB NOT NULL DEFAULT '{}'::jsonb,
  status                VARCHAR(30) NOT NULL, -- NOT_CONFIGURED | QUEUED | DELIVERED | FAILED | RETRYING
  http_status           INT,
  attempt_count         INT NOT NULL DEFAULT 1,
  latency_ms            INT,
  error_code            VARCHAR(80),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_int_event_created ON integration_event(created_at DESC);

CREATE TABLE IF NOT EXISTS reconciliation_record (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference           VARCHAR(50) UNIQUE NOT NULL,
  institution_id      UUID NOT NULL REFERENCES institution(id),
  guarantee_id        UUID REFERENCES guarantee(id),
  external_reference  VARCHAR(100),
  edgn_status         VARCHAR(40) NOT NULL,
  external_status     VARCHAR(40) NOT NULL,
  edgn_amount         NUMERIC(18,2),
  external_amount     NUMERIC(18,2),
  mismatch_type       VARCHAR(60) NOT NULL, -- MATCHED | STATUS_MISMATCH | AMOUNT_MISMATCH | MISSING_EXTERNAL
  resolution_status   VARCHAR(30) NOT NULL DEFAULT 'OPEN', -- MATCHED | OPEN | RESOLVED
  resolution_note     VARCHAR(600),
  resolved_by_user_id UUID REFERENCES platform_user(id),
  resolved_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS platform_fee_record (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference      VARCHAR(50) UNIQUE NOT NULL,
  institution_id UUID NOT NULL REFERENCES institution(id),
  guarantee_id   UUID REFERENCES guarantee(id),
  fee_type       VARCHAR(60) NOT NULL, -- ISSUANCE_EXCHANGE_FEE | VERIFICATION_FEE | SUBSCRIPTION
  amount         NUMERIC(18,2) NOT NULL,
  currency       VARCHAR(3) NOT NULL DEFAULT 'ETB',
  billing_status VARCHAR(30) NOT NULL DEFAULT 'PENDING', -- PENDING | INVOICED | SETTLED | WAIVED
  period_month   VARCHAR(7),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS idempotency_record (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key VARCHAR(120) NOT NULL,
  actor_user_id   UUID REFERENCES platform_user(id),
  method          VARCHAR(10) NOT NULL,
  path            VARCHAR(200) NOT NULL,
  request_hash    VARCHAR(64) NOT NULL,
  response_status INT NOT NULL,
  response_body   JSONB NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at      TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '24 hours'),
  UNIQUE (idempotency_key, actor_user_id, method, path)
);
