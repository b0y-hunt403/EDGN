CREATE SEQUENCE IF NOT EXISTS seq_fraud_alert START WITH 1001 INCREMENT BY 1;

CREATE TABLE IF NOT EXISTS fraud_rule (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code            VARCHAR(80) UNIQUE NOT NULL,
  name            VARCHAR(200) NOT NULL,
  category        VARCHAR(60) NOT NULL,
  description     VARCHAR(1000),
  severity        VARCHAR(20) NOT NULL DEFAULT 'MEDIUM',
  rule_type       VARCHAR(30) NOT NULL DEFAULT 'DETERMINISTIC',
  definition      JSONB NOT NULL DEFAULT '{}'::jsonb,
  status          VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
  version_no      INT NOT NULL DEFAULT 1,
  effective_from  DATE NOT NULL DEFAULT CURRENT_DATE,
  effective_to    DATE,
  created_by_user_id UUID REFERENCES platform_user(id),
  approved_by_user_id UUID REFERENCES platform_user(id),
  approved_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_fraud_rule_severity CHECK (severity IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  CONSTRAINT ck_fraud_rule_status CHECK (status IN ('DRAFT','ACTIVE','INACTIVE')),
  CONSTRAINT ck_fraud_rule_type CHECK (rule_type IN ('DETERMINISTIC')),
  CONSTRAINT ck_fraud_rule_dates CHECK (effective_to IS NULL OR effective_to >= effective_from)
);
CREATE INDEX IF NOT EXISTS ix_fraud_rule_status ON fraud_rule(status, effective_from DESC);

CREATE TABLE IF NOT EXISTS fraud_rule_version (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id         UUID NOT NULL REFERENCES fraud_rule(id) ON DELETE CASCADE,
  version_no      INT NOT NULL,
  definition      JSONB NOT NULL,
  severity        VARCHAR(20) NOT NULL,
  status          VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
  change_note     VARCHAR(1000),
  created_by_user_id UUID REFERENCES platform_user(id),
  approved_by_user_id UUID REFERENCES platform_user(id),
  approved_at     TIMESTAMPTZ,
  effective_from  DATE NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (rule_id, version_no),
  CONSTRAINT ck_fraud_rule_version_status CHECK (status IN ('DRAFT','ACTIVE','SUPERSEDED','ARCHIVED'))
);
CREATE INDEX IF NOT EXISTS ix_fraud_rule_version_rule ON fraud_rule_version(rule_id, version_no DESC);

CREATE TABLE IF NOT EXISTS fraud_alert (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference           VARCHAR(50) UNIQUE NOT NULL,
  rule_id             UUID REFERENCES fraud_rule(id) ON DELETE SET NULL,
  rule_code           VARCHAR(80) NOT NULL,
  severity            VARCHAR(20) NOT NULL,
  status              VARCHAR(30) NOT NULL DEFAULT 'OPEN',
  institution_id      UUID REFERENCES institution(id) ON DELETE SET NULL,
  guarantee_id        UUID REFERENCES guarantee(id) ON DELETE SET NULL,
  application_id      UUID REFERENCES guarantee_application(id) ON DELETE SET NULL,
  claim_id            UUID REFERENCES claim(id) ON DELETE SET NULL,
  dispute_id          UUID REFERENCES dispute(id) ON DELETE SET NULL,
  subject             VARCHAR(250) NOT NULL,
  detail              VARCHAR(2000) NOT NULL,
  risk_score          INT NOT NULL DEFAULT 0,
  dedupe_key          VARCHAR(200) UNIQUE NOT NULL,
  assigned_to_user_id UUID REFERENCES platform_user(id),
  disposition         VARCHAR(60),
  disposition_note    VARCHAR(2000),
  detected_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at           TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_fraud_alert_severity CHECK (severity IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  CONSTRAINT ck_fraud_alert_status CHECK (status IN (
    'OPEN','TRIAGED','INVESTIGATING','ESCALATED','CONFIRMED','FALSE_POSITIVE','CLOSED'
  ))
);
CREATE INDEX IF NOT EXISTS ix_fraud_alert_inst ON fraud_alert(institution_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_fraud_alert_status ON fraud_alert(status, severity, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_fraud_alert_guarantee ON fraud_alert(guarantee_id);
CREATE INDEX IF NOT EXISTS ix_fraud_alert_claim ON fraud_alert(claim_id);
CREATE INDEX IF NOT EXISTS ix_fraud_alert_assigned ON fraud_alert(assigned_to_user_id, status);

CREATE TABLE IF NOT EXISTS fraud_alert_event (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  alert_id        UUID NOT NULL REFERENCES fraud_alert(id) ON DELETE CASCADE,
  event_type      VARCHAR(60) NOT NULL,
  from_status     VARCHAR(30),
  to_status       VARCHAR(30),
  actor_user_id   UUID REFERENCES platform_user(id),
  actor_name      VARCHAR(200) NOT NULL,
  actor_role      VARCHAR(60) NOT NULL,
  detail          VARCHAR(2000),
  metadata        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_fraud_alert_event_alert ON fraud_alert_event(alert_id, created_at ASC);

DROP TRIGGER IF EXISTS trg_fraud_alert_event_immutable ON fraud_alert_event;
CREATE TRIGGER trg_fraud_alert_event_immutable
  BEFORE UPDATE OR DELETE ON fraud_alert_event
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_row_mutation();

INSERT INTO fraud_rule (code, name, category, description, severity, definition, status, version_no, effective_from)
VALUES
  ('DUP_APPLICATION', 'Duplicate guarantee application', 'DUPLICATE_APPLICATION',
   'Same applicant, contract reference, product and amount submitted more than once.',
   'HIGH', '{"windowDays":180}'::jsonb, 'ACTIVE', 1, CURRENT_DATE),
  ('DUP_CLAIM', 'Duplicate claim presentation', 'DUPLICATE_CLAIM',
   'Same guarantee, claimant and amount presented more than once.',
   'HIGH', '{"windowDays":365}'::jsonb, 'ACTIVE', 1, CURRENT_DATE),
  ('CLAIM_ABOVE_GUARANTEE', 'Claim exceeds guarantee face value', 'EXPOSURE_EXCEEDED',
   'A claim amount exceeds the guarantee face value.',
   'CRITICAL', '{}'::jsonb, 'ACTIVE', 1, CURRENT_DATE),
  ('CLAIM_ABOVE_REMAINING', 'Claim exceeds remaining liability', 'EXPOSURE_EXCEEDED',
   'Cumulative approved and pending claims exceed the guarantee remaining liability.',
   'CRITICAL', '{}'::jsonb, 'ACTIVE', 1, CURRENT_DATE),
  ('CLAIM_AFTER_EXPIRY', 'Claim presented after expiry', 'EXPIRY_ANOMALY',
   'A claim was submitted after the guarantee expiry date.',
   'HIGH', '{}'::jsonb, 'ACTIVE', 1, CURRENT_DATE),
  ('DUP_PAYMENT', 'Duplicate claim payment reference', 'PAYMENT_DUPLICATION',
   'The same claim has more than one settlement with the same payment reference.',
   'CRITICAL', '{}'::jsonb, 'ACTIVE', 1, CURRENT_DATE),
  ('SETTLEMENT_ABOVE_APPROVED', 'Settlement exceeds approved claim', 'SETTLEMENT_INCONSISTENCY',
   'A settlement amount exceeds the approved claim amount.',
   'HIGH', '{}'::jsonb, 'ACTIVE', 1, CURRENT_DATE),
  ('SIGNATURE_ANOMALY', 'Guarantee signature anomaly', 'SIGNATURE_ANOMALY',
   'A registered guarantee carries a non-valid signature or validation state.',
   'CRITICAL', '{}'::jsonb, 'ACTIVE', 1, CURRENT_DATE),
  ('DOCUMENT_DUPLICATE_HASH', 'Reused document digest', 'DOCUMENT_ANOMALY',
   'The same document digest is attached to more than one unrelated entity.',
   'MEDIUM', '{}'::jsonb, 'ACTIVE', 1, CURRENT_DATE),
  ('FAILED_AUTH_BURST', 'Repeated failed authentication', 'AUTH_ANOMALY',
   'More than five failed authentication events for the same actor in fifteen minutes.',
   'HIGH', '{"threshold":5,"windowMinutes":15}'::jsonb, 'ACTIVE', 1, CURRENT_DATE),
  ('PRIVILEGED_ACCESS_DENIED', 'Repeated privileged access denial', 'PRIVILEGED_ACCESS',
   'More than three denied privileged actions for the same actor in one hour.',
   'MEDIUM', '{"threshold":3,"windowMinutes":60}'::jsonb, 'ACTIVE', 1, CURRENT_DATE),
  ('QR_ABUSE', 'Abnormal public verification activity', 'QR_ABUSE',
   'More than twenty unsuccessful public verification attempts from one address in one hour.',
   'MEDIUM', '{"threshold":20,"windowMinutes":60}'::jsonb, 'ACTIVE', 1, CURRENT_DATE)
ON CONFLICT (code) DO NOTHING;
