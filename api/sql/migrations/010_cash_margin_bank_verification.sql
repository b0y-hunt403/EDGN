-- Migration 010: Bank account verification, balance inquiry, and Cash Margin
-- transfer / hold / release / refund ledger (NDGP "Hold and release" + "Letter" specs).
--
-- Core Banking remains the authoritative source of balances and financial execution.
-- NDGP stores evidence, workflow state, and reconciliation references only. A transaction
-- is never marked SUCCESS without an adapter execution confirmation.

CREATE SEQUENCE IF NOT EXISTS seq_cm_ledger START WITH 1001 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_cm_txn START WITH 1001 INCREMENT BY 1;

-- ---------------------------------------------------------------------------
-- Applicant bank account (held by the issuer relationship). Full account number
-- is stored for adapter calls but is always masked in API responses.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bank_account (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  issuer_institution_id UUID NOT NULL REFERENCES institution(id) ON DELETE CASCADE,
  applicant_institution_id UUID REFERENCES institution(id) ON DELETE SET NULL,
  application_id        UUID REFERENCES guarantee_application(id) ON DELETE SET NULL,
  account_holder_name   VARCHAR(250),
  account_number        VARCHAR(64) NOT NULL,
  account_number_last4  VARCHAR(4) NOT NULL,
  account_number_hash   VARCHAR(64) NOT NULL,
  bank_code             VARCHAR(40),
  currency              VARCHAR(3) NOT NULL DEFAULT 'ETB',
  customer_tin          VARCHAR(40),
  status                VARCHAR(30) NOT NULL DEFAULT 'UNVERIFIED', -- UNVERIFIED | ACTIVE | BLOCKED | CLOSED
  verification_status   VARCHAR(30) NOT NULL DEFAULT 'PENDING',    -- PENDING | VERIFIED | FAILED | UNAVAILABLE
  verified_at           TIMESTAMPTZ,
  adapter_code          VARCHAR(60),
  adapter_reference     VARCHAR(120),
  created_by_user_id    UUID REFERENCES platform_user(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (issuer_institution_id, account_number_hash)
);
CREATE INDEX IF NOT EXISTS ix_bank_account_issuer ON bank_account(issuer_institution_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_bank_account_app ON bank_account(application_id);

CREATE TABLE IF NOT EXISTS bank_account_verification (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  issuer_institution_id UUID NOT NULL REFERENCES institution(id) ON DELETE CASCADE,
  bank_account_id    UUID REFERENCES bank_account(id) ON DELETE SET NULL,
  application_id     UUID REFERENCES guarantee_application(id) ON DELETE SET NULL,
  requested_by_user_id UUID REFERENCES platform_user(id),
  adapter_code       VARCHAR(60) NOT NULL,
  environment        VARCHAR(20) NOT NULL, -- SANDBOX | PRODUCTION | UNAVAILABLE
  status             VARCHAR(30) NOT NULL, -- VERIFIED | FAILED | UNAVAILABLE
  account_status     VARCHAR(30),
  ownership_match    BOOLEAN,
  tin_match          BOOLEAN,
  result_json        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_bank_acct_verif_issuer ON bank_account_verification(issuer_institution_id, created_at DESC);

CREATE TABLE IF NOT EXISTS bank_balance_inquiry (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  issuer_institution_id UUID NOT NULL REFERENCES institution(id) ON DELETE CASCADE,
  bank_account_id    UUID NOT NULL REFERENCES bank_account(id) ON DELETE CASCADE,
  requested_by_user_id UUID REFERENCES platform_user(id),
  adapter_code       VARCHAR(60) NOT NULL,
  environment        VARCHAR(20) NOT NULL,
  ledger_balance     NUMERIC(18,2),
  available_balance  NUMERIC(18,2),
  existing_holds     NUMERIC(18,2),
  currency           VARCHAR(3),
  status             VARCHAR(30) NOT NULL, -- SUCCESS | FAILED | UNAVAILABLE
  result_json        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_bank_balance_acct ON bank_balance_inquiry(bank_account_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- Cash margin ledger: one record per guarantee/collateral arrangement.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cash_margin_ledger (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference              VARCHAR(50) UNIQUE NOT NULL,
  guarantee_id           UUID REFERENCES guarantee(id) ON DELETE SET NULL,
  application_id         UUID REFERENCES guarantee_application(id) ON DELETE SET NULL,
  applicant_institution_id UUID REFERENCES institution(id) ON DELETE SET NULL,
  issuer_institution_id  UUID NOT NULL REFERENCES institution(id) ON DELETE CASCADE,
  source_account_id      UUID REFERENCES bank_account(id) ON DELETE SET NULL,
  margin_account_reference VARCHAR(120),
  guarantee_amount       NUMERIC(18,2) NOT NULL,
  margin_percentage      NUMERIC(7,4),
  margin_amount          NUMERIC(18,2) NOT NULL,
  currency               VARCHAR(3) NOT NULL DEFAULT 'ETB',
  method                 VARCHAR(40) NOT NULL, -- TRANSFER_TO_CASH_MARGIN_ACCOUNT | BLOCK_IN_APPLICANT_ACCOUNT
  status                 VARCHAR(40) NOT NULL DEFAULT 'INITIATED',
  bank_transaction_reference VARCHAR(120),
  bank_confirmation_reference VARCHAR(120),
  transferred_at         TIMESTAMPTZ,
  released_at            TIMESTAMPTZ,
  refunded_at            TIMESTAMPTZ,
  created_by_user_id     UUID REFERENCES platform_user(id),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_cm_ledger_issuer ON cash_margin_ledger(issuer_institution_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_cm_ledger_guarantee ON cash_margin_ledger(guarantee_id);
CREATE INDEX IF NOT EXISTS ix_cm_ledger_app ON cash_margin_ledger(application_id);

CREATE TABLE IF NOT EXISTS cash_margin_transaction (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference             VARCHAR(50) UNIQUE NOT NULL,
  ledger_id             UUID NOT NULL REFERENCES cash_margin_ledger(id) ON DELETE CASCADE,
  action                VARCHAR(30) NOT NULL, -- TRANSFER | HOLD | RELEASE | REFUND
  amount                NUMERIC(18,2) NOT NULL,
  currency              VARCHAR(3) NOT NULL DEFAULT 'ETB',
  status                VARCHAR(40) NOT NULL DEFAULT 'INITIATED',
  initiated_by_user_id  UUID NOT NULL REFERENCES platform_user(id),
  approved_by_user_id   UUID REFERENCES platform_user(id),
  rejected_by_user_id   UUID REFERENCES platform_user(id),
  decision_reason       VARCHAR(1000),
  idempotency_key       VARCHAR(120) UNIQUE,
  adapter_code          VARCHAR(60),
  environment           VARCHAR(20),
  adapter_reference     VARCHAR(120),
  adapter_status        VARCHAR(60),
  attempt_count         INT NOT NULL DEFAULT 0,
  last_error            VARCHAR(1000),
  requested_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_at           TIMESTAMPTZ,
  executed_at           TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_cm_txn_ledger ON cash_margin_transaction(ledger_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_cm_txn_status ON cash_margin_transaction(status, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_cm_txn_initiator ON cash_margin_transaction(initiated_by_user_id);
