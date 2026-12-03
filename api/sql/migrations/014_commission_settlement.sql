CREATE SEQUENCE IF NOT EXISTS seq_tariff START WITH 1001 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_invoice START WITH 1001 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_commission_settlement START WITH 1001 INCREMENT BY 1;

CREATE TABLE IF NOT EXISTS tariff_schedule (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code            VARCHAR(60) NOT NULL,
  name            VARCHAR(200) NOT NULL,
  version_no      INT NOT NULL DEFAULT 1,
  product_code    VARCHAR(60),
  fee_type        VARCHAR(60) NOT NULL,
  calculation     VARCHAR(40) NOT NULL DEFAULT 'PERCENTAGE_WITH_MIN',
  rate_percent    NUMERIC(9,5),
  flat_amount     NUMERIC(18,2),
  min_amount      NUMERIC(18,2),
  max_amount      NUMERIC(18,2),
  currency        VARCHAR(3) NOT NULL DEFAULT 'ETB',
  status          VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
  effective_from  DATE NOT NULL DEFAULT CURRENT_DATE,
  effective_to    DATE,
  approved_by_user_id UUID REFERENCES platform_user(id),
  approved_at     TIMESTAMPTZ,
  created_by_user_id  UUID REFERENCES platform_user(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (code, version_no),
  CONSTRAINT ck_tariff_calculation CHECK (calculation IN (
    'FLAT','PERCENTAGE','PERCENTAGE_WITH_MIN','PERCENTAGE_WITH_MIN_MAX'
  )),
  CONSTRAINT ck_tariff_status CHECK (status IN ('DRAFT','ACTIVE','RETIRED')),
  CONSTRAINT ck_tariff_dates CHECK (effective_to IS NULL OR effective_to >= effective_from),
  CONSTRAINT ck_tariff_amounts CHECK (
    (calculation = 'FLAT' AND flat_amount IS NOT NULL)
    OR (calculation <> 'FLAT' AND rate_percent IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS ix_tariff_active
  ON tariff_schedule(fee_type, product_code, status, effective_from DESC);

INSERT INTO tariff_schedule
  (code, name, version_no, product_code, fee_type, calculation, rate_percent,
   min_amount, currency, status, effective_from, approved_at)
VALUES
  ('ISSUANCE_EXCHANGE_FEE_STD', 'Standard issuance exchange fee', 1, NULL,
   'ISSUANCE_EXCHANGE_FEE', 'PERCENTAGE_WITH_MIN', 0.05000, 250.00, 'ETB',
   'ACTIVE', CURRENT_DATE, now())
ON CONFLICT (code, version_no) DO NOTHING;

CREATE TABLE IF NOT EXISTS invoice (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference       VARCHAR(50) UNIQUE NOT NULL,
  invoice_number  VARCHAR(50) UNIQUE NOT NULL,
  institution_id  UUID NOT NULL REFERENCES institution(id),
  period_month    VARCHAR(7) NOT NULL,
  currency        VARCHAR(3) NOT NULL DEFAULT 'ETB',
  subtotal        NUMERIC(18,2) NOT NULL DEFAULT 0,
  tax_amount      NUMERIC(18,2) NOT NULL DEFAULT 0,
  total_amount    NUMERIC(18,2) NOT NULL DEFAULT 0,
  amount_paid     NUMERIC(18,2) NOT NULL DEFAULT 0,
  status          VARCHAR(30) NOT NULL DEFAULT 'DRAFT',
  due_date        DATE,
  issued_at       TIMESTAMPTZ,
  paid_at         TIMESTAMPTZ,
  notes           VARCHAR(2000),
  created_by_user_id UUID NOT NULL REFERENCES platform_user(id),
  issued_by_user_id  UUID REFERENCES platform_user(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_invoice_status CHECK (status IN (
    'DRAFT','ISSUED','PARTIALLY_PAID','PAID','OVERDUE','VOID'
  )),
  CONSTRAINT ck_invoice_amounts CHECK (
    subtotal >= 0 AND tax_amount >= 0 AND total_amount >= 0 AND amount_paid >= 0
  )
);
CREATE INDEX IF NOT EXISTS ix_invoice_inst ON invoice(institution_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_invoice_status ON invoice(status, due_date);

CREATE TABLE IF NOT EXISTS invoice_line (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id    UUID NOT NULL REFERENCES invoice(id) ON DELETE CASCADE,
  fee_record_id UUID REFERENCES platform_fee_record(id),
  tariff_id     UUID REFERENCES tariff_schedule(id),
  guarantee_id  UUID REFERENCES guarantee(id),
  fee_type      VARCHAR(60) NOT NULL,
  description   VARCHAR(300) NOT NULL,
  quantity      NUMERIC(18,4) NOT NULL DEFAULT 1,
  unit_amount   NUMERIC(18,2) NOT NULL,
  line_amount   NUMERIC(18,2) NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_invoice_line_invoice ON invoice_line(invoice_id);
CREATE UNIQUE INDEX IF NOT EXISTS ux_invoice_line_fee
  ON invoice_line(fee_record_id) WHERE fee_record_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS invoice_event (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id    UUID NOT NULL REFERENCES invoice(id) ON DELETE CASCADE,
  event_type    VARCHAR(60) NOT NULL,
  from_status   VARCHAR(30),
  to_status     VARCHAR(30),
  actor_user_id UUID REFERENCES platform_user(id),
  actor_name    VARCHAR(200) NOT NULL,
  actor_role    VARCHAR(60) NOT NULL,
  detail        VARCHAR(2000),
  metadata      JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_invoice_event_invoice ON invoice_event(invoice_id, created_at ASC);

DROP TRIGGER IF EXISTS trg_invoice_event_immutable ON invoice_event;
CREATE TRIGGER trg_invoice_event_immutable
  BEFORE UPDATE OR DELETE ON invoice_event
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_row_mutation();

CREATE TABLE IF NOT EXISTS commission_settlement (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference           VARCHAR(50) UNIQUE NOT NULL,
  invoice_id          UUID NOT NULL REFERENCES invoice(id),
  institution_id      UUID NOT NULL REFERENCES institution(id),
  amount              NUMERIC(18,2) NOT NULL,
  currency            VARCHAR(3) NOT NULL DEFAULT 'ETB',
  settlement_mode     VARCHAR(40) NOT NULL DEFAULT 'MANUAL_RECORD',
  payment_reference   VARCHAR(160) NOT NULL,
  payment_method      VARCHAR(40) NOT NULL DEFAULT 'BANK_TRANSFER',
  bank_confirmation_ref VARCHAR(160),
  status              VARCHAR(30) NOT NULL DEFAULT 'RECORDED',
  idempotency_key     VARCHAR(160) UNIQUE,
  recorded_by_user_id UUID NOT NULL REFERENCES platform_user(id),
  verified_by_user_id UUID REFERENCES platform_user(id),
  verified_at         TIMESTAMPTZ,
  settled_at          TIMESTAMPTZ,
  reversal_reason     VARCHAR(2000),
  notes               VARCHAR(2000),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_settlement_mode CHECK (settlement_mode IN ('MANUAL_RECORD','SANDBOX')),
  CONSTRAINT ck_settlement_status CHECK (status IN (
    'RECORDED','VERIFIED','SETTLED','REVERSED','REJECTED'
  )),
  CONSTRAINT ck_settlement_amount CHECK (amount > 0)
);
CREATE INDEX IF NOT EXISTS ix_settlement_invoice ON commission_settlement(invoice_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_settlement_inst ON commission_settlement(institution_id, status);

CREATE TABLE IF NOT EXISTS commission_settlement_event (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  settlement_id UUID NOT NULL REFERENCES commission_settlement(id) ON DELETE CASCADE,
  event_type    VARCHAR(60) NOT NULL,
  from_status   VARCHAR(30),
  to_status     VARCHAR(30),
  actor_user_id UUID REFERENCES platform_user(id),
  actor_name    VARCHAR(200) NOT NULL,
  actor_role    VARCHAR(60) NOT NULL,
  detail        VARCHAR(2000),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_settlement_event ON commission_settlement_event(settlement_id, created_at ASC);

DROP TRIGGER IF EXISTS trg_settlement_event_immutable ON commission_settlement_event;
CREATE TRIGGER trg_settlement_event_immutable
  BEFORE UPDATE OR DELETE ON commission_settlement_event
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_row_mutation();
