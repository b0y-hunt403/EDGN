CREATE SEQUENCE IF NOT EXISTS seq_support_ticket START WITH 1001 INCREMENT BY 1;

CREATE TABLE IF NOT EXISTS support_ticket (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference           VARCHAR(50) UNIQUE NOT NULL,
  institution_id      UUID REFERENCES institution(id),
  requester_user_id   UUID NOT NULL REFERENCES platform_user(id),
  requester_name      VARCHAR(200) NOT NULL,
  requester_email     VARCHAR(254) NOT NULL,
  requester_role      VARCHAR(60) NOT NULL,
  category            VARCHAR(60) NOT NULL DEFAULT 'GENERAL',
  subject             VARCHAR(200) NOT NULL,
  description         TEXT NOT NULL,
  priority            VARCHAR(20) NOT NULL DEFAULT 'NORMAL',
  status              VARCHAR(30) NOT NULL DEFAULT 'OPEN',
  assigned_to_user_id UUID REFERENCES platform_user(id),
  escalation_reason   VARCHAR(1000),
  resolution_summary  VARCHAR(2000),
  resolved_at         TIMESTAMPTZ,
  closed_at           TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_support_status CHECK (status IN (
    'OPEN','ASSIGNED','IN_PROGRESS','WAITING_FOR_USER','ESCALATED','RESOLVED','CLOSED'
  )),
  CONSTRAINT ck_support_priority CHECK (priority IN ('LOW','NORMAL','HIGH','URGENT')),
  CONSTRAINT ck_support_category CHECK (category IN (
    'GENERAL','ACCOUNT_ACCESS','ONBOARDING','BRANCH','INTEGRATION','INCIDENT','FINANCIAL','TECHNICAL'
  ))
);
CREATE INDEX IF NOT EXISTS ix_support_ticket_inst ON support_ticket(institution_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_support_ticket_status ON support_ticket(status, priority, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_support_ticket_assignee ON support_ticket(assigned_to_user_id, status);

CREATE TABLE IF NOT EXISTS support_ticket_event (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id     UUID NOT NULL REFERENCES support_ticket(id) ON DELETE CASCADE,
  event_type    VARCHAR(60) NOT NULL,
  from_status   VARCHAR(30),
  to_status     VARCHAR(30),
  actor_user_id UUID REFERENCES platform_user(id),
  actor_name    VARCHAR(200),
  actor_role    VARCHAR(60),
  visibility    VARCHAR(20) NOT NULL DEFAULT 'PUBLIC',
  detail        VARCHAR(2000) NOT NULL,
  metadata      JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_support_event_visibility CHECK (visibility IN ('PUBLIC','INTERNAL'))
);
CREATE INDEX IF NOT EXISTS ix_support_ticket_event ON support_ticket_event(ticket_id, created_at ASC);

DROP TRIGGER IF EXISTS trg_support_ticket_event_immutable ON support_ticket_event;
CREATE TRIGGER trg_support_ticket_event_immutable
  BEFORE UPDATE OR DELETE ON support_ticket_event
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_row_mutation();

ALTER TABLE signing_certificate
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES institution_branch(id);
ALTER TABLE signing_certificate
  ADD COLUMN IF NOT EXISTS certificate_type VARCHAR(40) NOT NULL DEFAULT 'SIGNING';
ALTER TABLE signing_certificate
  ADD COLUMN IF NOT EXISTS algorithm VARCHAR(40);
ALTER TABLE signing_certificate
  ADD COLUMN IF NOT EXISTS signing_identity VARCHAR(200);
ALTER TABLE signing_certificate
  ADD COLUMN IF NOT EXISTS renewal_of_certificate_id UUID REFERENCES signing_certificate(id);
ALTER TABLE signing_certificate
  ADD COLUMN IF NOT EXISTS activated_at TIMESTAMPTZ;
ALTER TABLE signing_certificate
  ADD COLUMN IF NOT EXISTS status_changed_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE signing_certificate DROP CONSTRAINT IF EXISTS ck_certificate_status;
ALTER TABLE signing_certificate ADD CONSTRAINT ck_certificate_status CHECK (status IN (
  'NOT_CONFIGURED','PENDING_REGISTRATION','ACTIVE','EXPIRING_SOON','EXPIRED',
  'SUSPENDED','REVOKED','REPLACED','FAILED_VALIDATION'
));
ALTER TABLE signing_certificate DROP CONSTRAINT IF EXISTS ck_certificate_type;
ALTER TABLE signing_certificate ADD CONSTRAINT ck_certificate_type CHECK (certificate_type IN (
  'SIGNING','AUTHENTICATION','ENCRYPTION','SEAL'
));

CREATE INDEX IF NOT EXISTS ix_certificate_branch ON signing_certificate(branch_id, status);
CREATE INDEX IF NOT EXISTS ix_certificate_expiry ON signing_certificate(valid_to, status);
