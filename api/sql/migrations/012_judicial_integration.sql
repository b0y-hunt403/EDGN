CREATE SEQUENCE IF NOT EXISTS seq_judicial_decision START WITH 1001 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_judicial_instruction START WITH 1001 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_judicial_appeal START WITH 1001 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_judicial_hearing START WITH 1001 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_judicial_info_request START WITH 1001 INCREMENT BY 1;

CREATE TABLE IF NOT EXISTS court_profile (
  institution_id           UUID PRIMARY KEY REFERENCES institution(id) ON DELETE CASCADE,
  court_code               VARCHAR(40) UNIQUE NOT NULL,
  court_level              VARCHAR(50) NOT NULL,
  jurisdiction             VARCHAR(200),
  integration_mode         VARCHAR(30) NOT NULL DEFAULT 'MANUAL',
  data_sharing_agreement_ref VARCHAR(160),
  contact_email            VARCHAR(254),
  contact_phone            VARCHAR(40),
  status                   VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_court_profile_mode CHECK (integration_mode IN ('MANUAL','SANDBOX','PRODUCTION')),
  CONSTRAINT ck_court_profile_status CHECK (status IN ('ACTIVE','SUSPENDED','CLOSED'))
);
CREATE INDEX IF NOT EXISTS ix_court_profile_level ON court_profile(court_level, status);

ALTER TABLE judicial_case ADD COLUMN IF NOT EXISTS court_institution_id UUID REFERENCES institution(id) ON DELETE RESTRICT;
ALTER TABLE judicial_case ADD COLUMN IF NOT EXISTS court_level VARCHAR(50);
ALTER TABLE judicial_case ADD COLUMN IF NOT EXISTS jurisdiction VARCHAR(200);
ALTER TABLE judicial_case ADD COLUMN IF NOT EXISTS source_channel VARCHAR(40) NOT NULL DEFAULT 'NGELP_REFERRAL';
ALTER TABLE judicial_case ADD COLUMN IF NOT EXISTS assigned_judge_user_id UUID REFERENCES platform_user(id);
ALTER TABLE judicial_case ADD COLUMN IF NOT EXISTS court_clerk_user_id UUID REFERENCES platform_user(id);
ALTER TABLE judicial_case ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMPTZ;
ALTER TABLE judicial_case ADD COLUMN IF NOT EXISTS case_linked_at TIMESTAMPTZ;
ALTER TABLE judicial_case ADD COLUMN IF NOT EXISTS decision_status VARCHAR(40) NOT NULL DEFAULT 'NONE';
ALTER TABLE judicial_case ADD COLUMN IF NOT EXISTS appeal_status VARCHAR(40) NOT NULL DEFAULT 'NONE';
ALTER TABLE judicial_case ADD COLUMN IF NOT EXISTS execution_status VARCHAR(40) NOT NULL DEFAULT 'NOT_STARTED';
ALTER TABLE judicial_case ADD COLUMN IF NOT EXISTS authentication_status VARCHAR(40) NOT NULL DEFAULT 'NOT_APPLICABLE';
ALTER TABLE judicial_case ADD COLUMN IF NOT EXISTS confidentiality VARCHAR(30) NOT NULL DEFAULT 'RESTRICTED';
ALTER TABLE judicial_case ADD COLUMN IF NOT EXISTS closure_reason VARCHAR(2000);
ALTER TABLE judicial_case ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS ix_judicial_case_court ON judicial_case(court_institution_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_judicial_case_status ON judicial_case(status, created_at DESC);

ALTER TABLE judicial_case DROP CONSTRAINT IF EXISTS ck_judicial_case_status;
ALTER TABLE judicial_case
  ADD CONSTRAINT ck_judicial_case_status CHECK (status IN (
    'REFERRED','REFERRAL_PREPARED','REFERRAL_SENT','ACKNOWLEDGED','COURT_ACCEPTED',
    'CASE_LINKED','JUDICIAL_REVIEW','INFORMATION_REQUESTED','HEARINGS','DECISION_ISSUED',
    'DECISION_AUTHENTICATED','INSTRUCTION_ISSUED','BANK_ACKNOWLEDGED',
    'EXECUTION_IN_PROGRESS','APPEALED','CLOSED','REFERRAL_REJECTED'
  ));

CREATE TABLE IF NOT EXISTS judicial_case_event (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  judicial_case_id UUID NOT NULL REFERENCES judicial_case(id) ON DELETE CASCADE,
  event_type     VARCHAR(80) NOT NULL,
  from_status    VARCHAR(40),
  to_status      VARCHAR(40),
  actor_user_id  UUID REFERENCES platform_user(id),
  actor_name     VARCHAR(200) NOT NULL,
  actor_role     VARCHAR(60) NOT NULL,
  detail         VARCHAR(2000),
  metadata       JSONB NOT NULL DEFAULT '{}'::jsonb,
  correlation_id VARCHAR(80),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_judicial_event_case ON judicial_case_event(judicial_case_id, created_at ASC);

DROP TRIGGER IF EXISTS trg_judicial_event_immutable ON judicial_case_event;
CREATE TRIGGER trg_judicial_event_immutable
  BEFORE UPDATE OR DELETE ON judicial_case_event
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_row_mutation();

CREATE TABLE IF NOT EXISTS judicial_hearing (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference       VARCHAR(50) UNIQUE NOT NULL,
  judicial_case_id UUID NOT NULL REFERENCES judicial_case(id) ON DELETE CASCADE,
  hearing_type    VARCHAR(60) NOT NULL DEFAULT 'HEARING',
  scheduled_at    TIMESTAMPTZ NOT NULL,
  location        VARCHAR(250),
  judge_user_id   UUID REFERENCES platform_user(id),
  status          VARCHAR(30) NOT NULL DEFAULT 'SCHEDULED',
  outcome         VARCHAR(2000),
  next_hearing_at TIMESTAMPTZ,
  notes           VARCHAR(2000),
  created_by_user_id UUID NOT NULL REFERENCES platform_user(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_judicial_hearing_status CHECK (status IN ('SCHEDULED','HELD','ADJOURNED','CANCELLED'))
);
CREATE INDEX IF NOT EXISTS ix_judicial_hearing_case ON judicial_hearing(judicial_case_id, scheduled_at ASC);

CREATE TABLE IF NOT EXISTS judicial_information_request (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference       VARCHAR(50) UNIQUE NOT NULL,
  judicial_case_id UUID NOT NULL REFERENCES judicial_case(id) ON DELETE CASCADE,
  direction       VARCHAR(30) NOT NULL DEFAULT 'COURT_TO_PARTY',
  subject         VARCHAR(250) NOT NULL,
  body            VARCHAR(4000) NOT NULL,
  requested_by_user_id UUID NOT NULL REFERENCES platform_user(id),
  due_date        DATE,
  status          VARCHAR(30) NOT NULL DEFAULT 'OPEN',
  response        VARCHAR(4000),
  responded_by_user_id UUID REFERENCES platform_user(id),
  responded_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_judicial_info_direction CHECK (direction IN ('COURT_TO_PARTY','PARTY_TO_COURT')),
  CONSTRAINT ck_judicial_info_status CHECK (status IN ('OPEN','RESPONDED','CLOSED','OVERDUE','CANCELLED'))
);
CREATE INDEX IF NOT EXISTS ix_judicial_info_case ON judicial_information_request(judicial_case_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_judicial_info_status ON judicial_information_request(status, due_date);

CREATE TABLE IF NOT EXISTS judicial_decision (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference             VARCHAR(50) UNIQUE NOT NULL,
  judicial_case_id      UUID NOT NULL REFERENCES judicial_case(id) ON DELETE CASCADE,
  external_decision_ref VARCHAR(160),
  decision_type         VARCHAR(40) NOT NULL DEFAULT 'ORDER',
  title                 VARCHAR(250) NOT NULL,
  summary               VARCHAR(4000) NOT NULL,
  full_text             VARCHAR(12000),
  issued_date           DATE NOT NULL,
  document_id           UUID REFERENCES document(id) ON DELETE RESTRICT,
  document_hash         VARCHAR(64),
  authentication_status VARCHAR(40) NOT NULL DEFAULT 'PENDING',
  authentication_method VARCHAR(60),
  verified_by_user_id   UUID REFERENCES platform_user(id),
  verified_at           TIMESTAMPTZ,
  verification_evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
  verification_notes    VARCHAR(2000),
  operational_action    VARCHAR(60) NOT NULL DEFAULT 'NONE',
  action_status         VARCHAR(40) NOT NULL DEFAULT 'NOT_AUTHORIZED',
  action_authorized_by  UUID REFERENCES platform_user(id),
  action_authorized_at  TIMESTAMPTZ,
  action_applied_at     TIMESTAMPTZ,
  is_final              BOOLEAN NOT NULL DEFAULT FALSE,
  appealable            BOOLEAN NOT NULL DEFAULT TRUE,
  appeal_deadline       DATE,
  created_by_user_id    UUID NOT NULL REFERENCES platform_user(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_judicial_decision_auth CHECK (authentication_status IN ('PENDING','AUTHENTICATED','REJECTED','INDETERMINATE')),
  CONSTRAINT ck_judicial_decision_action CHECK (operational_action IN (
    'NONE','MAINTAIN_LEGAL_HOLD','RELEASE_LEGAL_HOLD','INSTRUCT_BANK','SUSPEND_GUARANTEE','CLOSE_CASE'
  )),
  CONSTRAINT ck_judicial_decision_action_status CHECK (action_status IN (
    'NOT_AUTHORIZED','AUTHORIZED','APPLIED','REJECTED'
  ))
);
CREATE INDEX IF NOT EXISTS ix_judicial_decision_case ON judicial_decision(judicial_case_id, issued_date DESC);
CREATE INDEX IF NOT EXISTS ix_judicial_decision_auth ON judicial_decision(authentication_status, created_at DESC);

CREATE TABLE IF NOT EXISTS judicial_appeal (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference             VARCHAR(50) UNIQUE NOT NULL,
  judicial_case_id      UUID NOT NULL REFERENCES judicial_case(id) ON DELETE CASCADE,
  decision_id           UUID NOT NULL REFERENCES judicial_decision(id) ON DELETE RESTRICT,
  appeal_reference      VARCHAR(160),
  filed_by_user_id      UUID NOT NULL REFERENCES platform_user(id),
  filed_by_party        VARCHAR(250) NOT NULL,
  filed_date            DATE NOT NULL,
  status                VARCHAR(30) NOT NULL DEFAULT 'FILED',
  outcome               VARCHAR(4000),
  decided_date          DATE,
  notes                 VARCHAR(2000),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_judicial_appeal_status CHECK (status IN ('FILED','UNDER_REVIEW','DECIDED','WITHDRAWN','DISMISSED'))
);
CREATE INDEX IF NOT EXISTS ix_judicial_appeal_case ON judicial_appeal(judicial_case_id, filed_date DESC);

CREATE TABLE IF NOT EXISTS judicial_instruction (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference             VARCHAR(50) UNIQUE NOT NULL,
  judicial_case_id      UUID NOT NULL REFERENCES judicial_case(id) ON DELETE CASCADE,
  decision_id           UUID NOT NULL REFERENCES judicial_decision(id) ON DELETE RESTRICT,
  issuer_institution_id UUID NOT NULL REFERENCES institution(id) ON DELETE RESTRICT,
  instruction_type      VARCHAR(60) NOT NULL,
  instruction_text      VARCHAR(4000) NOT NULL,
  issuing_authority     VARCHAR(250) NOT NULL,
  status                VARCHAR(30) NOT NULL DEFAULT 'ISSUED',
  issued_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  acknowledged_by_user_id UUID REFERENCES platform_user(id),
  acknowledged_at       TIMESTAMPTZ,
  executed_by_user_id   UUID REFERENCES platform_user(id),
  executed_at           TIMESTAMPTZ,
  rejection_reason      VARCHAR(2000),
  execution_notes       VARCHAR(2000),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_judicial_instruction_status CHECK (status IN ('ISSUED','ACKNOWLEDGED','EXECUTED','REJECTED','CANCELLED'))
);
CREATE INDEX IF NOT EXISTS ix_judicial_instruction_case ON judicial_instruction(judicial_case_id, issued_at DESC);
CREATE INDEX IF NOT EXISTS ix_judicial_instruction_issuer ON judicial_instruction(issuer_institution_id, status);

CREATE INDEX IF NOT EXISTS ix_evidence_judicial_case ON evidence_record(judicial_case_id, created_at DESC);
