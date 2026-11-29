-- ---------------------------------------------------------------------------
-- V4: configurable guarantee product catalogue with versioned, effective-dated
-- rule payloads (SRS 4.3, 5.1-5.12).
-- ---------------------------------------------------------------------------

CREATE TABLE guarantee_product (
  id               UUID PRIMARY KEY,
  code             VARCHAR(60)  NOT NULL,
  name             VARCHAR(200) NOT NULL,
  guarantee_type   VARCHAR(40)  NOT NULL,
  description      VARCHAR(1000),
  active           BOOLEAN      NOT NULL DEFAULT TRUE,
  row_version      BIGINT       NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_by       VARCHAR(120),
  updated_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_by       VARCHAR(120),
  correlation_id   VARCHAR(64),
  CONSTRAINT ux_guarantee_product_code UNIQUE (code),
  CONSTRAINT ck_guarantee_product_type CHECK (guarantee_type IN (
      'BID_GUARANTEE','PERFORMANCE_GUARANTEE','ADVANCE_PAYMENT_GUARANTEE','RETENTION_GUARANTEE',
      'PAYMENT_GUARANTEE','SUPPLIERS_CREDIT_GUARANTEE','CUSTOMS_DUTY_GUARANTEE',
      'CUSTOMS_DISPUTE_GUARANTEE','LOAN_CREDIT_GUARANTEE','SHIPPING_STEAMERS_GUARANTEE',
      'FOREIGN_BANK_GUARANTEE','OTHER_CONTRACT_GUARANTEE'))
);
CREATE INDEX ix_guarantee_product_type ON guarantee_product(guarantee_type);
CREATE TRIGGER trg_guarantee_product_touch BEFORE INSERT ON guarantee_product
  FOR EACH ROW EXECUTE FUNCTION ngep_touch_audit();

CREATE TABLE guarantee_product_version (
  id                      UUID PRIMARY KEY,
  product_id              UUID        NOT NULL REFERENCES guarantee_product(id),
  version_number          INTEGER     NOT NULL,
  status                  VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
  effective_from          DATE        NOT NULL,
  effective_to            DATE,
  rule_payload            JSONB       NOT NULL DEFAULT '{}'::jsonb,
  required_fields         JSONB       NOT NULL DEFAULT '[]'::jsonb,
  required_evidence       JSONB       NOT NULL DEFAULT '[]'::jsonb,
  default_currency        VARCHAR(3)  NOT NULL DEFAULT 'ETB',
  allowed_currencies      VARCHAR(3)[] NOT NULL DEFAULT ARRAY['ETB','USD','EUR'],
  legal_source            VARCHAR(250),
  legal_source_version    VARCHAR(80),
  template_reference      VARCHAR(250),
  published_by            VARCHAR(160),
  published_at            TIMESTAMPTZ,
  change_summary          VARCHAR(1000),
  impact_assessment       VARCHAR(2000),
  row_version             BIGINT      NOT NULL DEFAULT 0,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by              VARCHAR(120),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by              VARCHAR(120),
  correlation_id          VARCHAR(64),
  CONSTRAINT ux_product_version UNIQUE (product_id, version_number),
  CONSTRAINT ck_product_version_status CHECK (status IN ('DRAFT','PUBLISHED','RETIRED')),
  CONSTRAINT ck_product_version_dates CHECK (effective_to IS NULL OR effective_to > effective_from)
);
CREATE INDEX ix_product_version_status ON guarantee_product_version(status);
CREATE INDEX ix_product_version_effective ON guarantee_product_version(effective_from);
CREATE TRIGGER trg_product_version_touch BEFORE INSERT ON guarantee_product_version
  FOR EACH ROW EXECUTE FUNCTION ngep_touch_audit();

-- A product version is immutable once published: only retirement is permitted.
CREATE OR REPLACE FUNCTION ngep_block_published_version_change() RETURNS TRIGGER AS $$
BEGIN
  IF OLD.status = 'PUBLISHED'
     AND (NEW.rule_payload IS DISTINCT FROM OLD.rule_payload
          OR NEW.required_fields IS DISTINCT FROM OLD.required_fields
          OR NEW.required_evidence IS DISTINCT FROM OLD.required_evidence
          OR NEW.effective_from IS DISTINCT FROM OLD.effective_from) THEN
    RAISE EXCEPTION 'Published product rule version % is immutable; publish a new version instead',
      OLD.version_number;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_product_version_immutable
  BEFORE UPDATE ON guarantee_product_version
  FOR EACH ROW EXECUTE FUNCTION ngep_block_published_version_change();