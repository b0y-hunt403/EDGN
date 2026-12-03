CREATE SEQUENCE IF NOT EXISTS seq_billing_refund START WITH 1001 INCREMENT BY 1;

ALTER TABLE institution
  ADD COLUMN IF NOT EXISTS logo_url VARCHAR(500);

ALTER TABLE tariff_schedule
  ADD COLUMN IF NOT EXISTS institution_type VARCHAR(40),
  ADD COLUMN IF NOT EXISTS fee_category VARCHAR(60),
  ADD COLUMN IF NOT EXISTS tax_rate_percent NUMERIC(7,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS reviewed_by_user_id UUID REFERENCES platform_user(id),
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS rejection_reason VARCHAR(1000);

ALTER TABLE tariff_schedule DROP CONSTRAINT IF EXISTS ck_tariff_status;
ALTER TABLE tariff_schedule ADD CONSTRAINT ck_tariff_status CHECK (
  status IN ('DRAFT','PENDING_APPROVAL','ACTIVE','REJECTED','RETIRED')
);

UPDATE tariff_schedule
SET fee_category = COALESCE(fee_category, fee_type)
WHERE fee_category IS NULL;

ALTER TABLE platform_fee_record
  ADD COLUMN IF NOT EXISTS fee_category VARCHAR(60),
  ADD COLUMN IF NOT EXISTS tax_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_channel VARCHAR(60),
  ADD COLUMN IF NOT EXISTS payment_reference VARCHAR(160),
  ADD COLUMN IF NOT EXISTS reconciliation_status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ;

UPDATE platform_fee_record
SET fee_category = COALESCE(fee_category, fee_type)
WHERE fee_category IS NULL;

CREATE INDEX IF NOT EXISTS ix_fee_category_status
  ON platform_fee_record(fee_category, billing_status, created_at DESC);

CREATE TABLE IF NOT EXISTS billing_refund (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference            VARCHAR(50) UNIQUE NOT NULL,
  institution_id       UUID NOT NULL REFERENCES institution(id) ON DELETE RESTRICT,
  fee_record_id        UUID REFERENCES platform_fee_record(id) ON DELETE RESTRICT,
  invoice_id           UUID REFERENCES invoice(id) ON DELETE RESTRICT,
  settlement_id        UUID REFERENCES commission_settlement(id) ON DELETE RESTRICT,
  refund_type          VARCHAR(20) NOT NULL DEFAULT 'REFUND',
  amount               NUMERIC(18,2) NOT NULL,
  currency             VARCHAR(3) NOT NULL DEFAULT 'ETB',
  reason               VARCHAR(2000) NOT NULL,
  evidence_ref         VARCHAR(300),
  status               VARCHAR(30) NOT NULL DEFAULT 'PENDING_APPROVAL',
  idempotency_key      VARCHAR(160) UNIQUE NOT NULL,
  requested_by_user_id UUID NOT NULL REFERENCES platform_user(id),
  approved_by_user_id  UUID REFERENCES platform_user(id),
  decision_note        VARCHAR(2000),
  decided_at           TIMESTAMPTZ,
  processed_at         TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_billing_refund_type CHECK (refund_type IN ('REFUND','REVERSAL')),
  CONSTRAINT ck_billing_refund_status CHECK (
    status IN ('PENDING_APPROVAL','APPROVED','PROCESSED','REJECTED')
  ),
  CONSTRAINT ck_billing_refund_amount CHECK (amount > 0),
  CONSTRAINT ck_billing_refund_source CHECK (
    fee_record_id IS NOT NULL OR invoice_id IS NOT NULL OR settlement_id IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS ix_billing_refund_inst
  ON billing_refund(institution_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_billing_refund_fee
  ON billing_refund(fee_record_id) WHERE fee_record_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_billing_refund_settlement
  ON billing_refund(settlement_id) WHERE settlement_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS billing_refund_event (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  refund_id     UUID NOT NULL REFERENCES billing_refund(id) ON DELETE CASCADE,
  event_type    VARCHAR(60) NOT NULL,
  from_status   VARCHAR(30),
  to_status     VARCHAR(30),
  actor_user_id UUID REFERENCES platform_user(id),
  actor_name    VARCHAR(200) NOT NULL,
  actor_role    VARCHAR(60) NOT NULL,
  detail        VARCHAR(2000),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_billing_refund_event
  ON billing_refund_event(refund_id, created_at ASC);

DROP TRIGGER IF EXISTS trg_billing_refund_event_immutable ON billing_refund_event;
CREATE TRIGGER trg_billing_refund_event_immutable
  BEFORE UPDATE OR DELETE ON billing_refund_event
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_row_mutation();

CREATE TABLE IF NOT EXISTS support_access_grant (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id           UUID NOT NULL REFERENCES support_ticket(id) ON DELETE CASCADE,
  institution_id      UUID REFERENCES institution(id) ON DELETE CASCADE,
  granted_to_user_id  UUID NOT NULL REFERENCES platform_user(id),
  approved_by_user_id UUID REFERENCES platform_user(id),
  purpose             VARCHAR(1000) NOT NULL,
  scope               VARCHAR(80) NOT NULL DEFAULT 'ACCOUNT_DIAGNOSTICS',
  status              VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  expires_at          TIMESTAMPTZ NOT NULL,
  revoked_at          TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_support_access_status CHECK (status IN ('REQUESTED','ACTIVE','EXPIRED','REVOKED'))
);
CREATE INDEX IF NOT EXISTS ix_support_access_ticket
  ON support_access_grant(ticket_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_support_access_user
  ON support_access_grant(granted_to_user_id, status, expires_at);
