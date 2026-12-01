-- Migration 008: Configurable Multi-Issuer Workflow Engine & National Exchange Separation

ALTER TABLE institution ADD COLUMN IF NOT EXISTS issuer_category VARCHAR(40) NOT NULL DEFAULT 'BANK';

CREATE TABLE IF NOT EXISTS workflow_definition (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id  UUID NOT NULL REFERENCES institution(id) ON DELETE CASCADE,
  code            VARCHAR(80) NOT NULL,
  name            VARCHAR(200) NOT NULL,
  workflow_mode   VARCHAR(40) NOT NULL, -- INTERNAL_NGELP | EXTERNAL_ISSUER | SIMPLIFIED_INTERNAL | MANUAL_AUTHORIZED | custom
  product_code    VARCHAR(60),
  description     VARCHAR(1000),
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_by      UUID REFERENCES platform_user(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (institution_id, code)
);
CREATE INDEX IF NOT EXISTS ix_wf_def_inst ON workflow_definition(institution_id, is_active);

CREATE TABLE IF NOT EXISTS workflow_definition_version (
  id                           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  definition_id                UUID NOT NULL REFERENCES workflow_definition(id) ON DELETE CASCADE,
  institution_id               UUID NOT NULL REFERENCES institution(id) ON DELETE CASCADE,
  version_no                   INT NOT NULL,
  status                       VARCHAR(30) NOT NULL DEFAULT 'DRAFT', -- DRAFT | APPROVED | SUPERSEDED | ARCHIVED
  workflow_mode                VARCHAR(40) NOT NULL,
  product_code                 VARCHAR(60),
  initial_issuer_stage         VARCHAR(80) NOT NULL,
  initial_canonical_status     VARCHAR(60) NOT NULL DEFAULT 'ISSUER_PROCESSING',
  assignment_policy            JSONB NOT NULL DEFAULT '{}'::jsonb,
  delegation_policy            JSONB NOT NULL DEFAULT '{}'::jsonb,
  issuance_confirmation_policy JSONB NOT NULL DEFAULT '{}'::jsonb,
  governance_locked            BOOLEAN NOT NULL DEFAULT TRUE,
  change_note                  VARCHAR(500),
  created_by                   UUID REFERENCES platform_user(id),
  approved_by                  UUID REFERENCES platform_user(id),
  approved_at                  TIMESTAMPTZ,
  effective_from               TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at                   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (definition_id, version_no)
);
CREATE INDEX IF NOT EXISTS ix_wf_ver_inst_status ON workflow_definition_version(institution_id, status, product_code);

CREATE TABLE IF NOT EXISTS workflow_stage (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id         UUID NOT NULL REFERENCES workflow_definition_version(id) ON DELETE CASCADE,
  stage_code         VARCHAR(80) NOT NULL,
  stage_name         VARCHAR(160) NOT NULL,
  stage_order        INT NOT NULL,
  canonical_status   VARCHAR(60) NOT NULL,
  queue_label        VARCHAR(120),
  required_roles     JSONB NOT NULL DEFAULT '[]'::jsonb,
  required_permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  required_evidence  JSONB NOT NULL DEFAULT '[]'::jsonb,
  decision_authority JSONB NOT NULL DEFAULT '{}'::jsonb,
  assignment_policy  JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_decision_stage  BOOLEAN NOT NULL DEFAULT FALSE,
  is_terminal        BOOLEAN NOT NULL DEFAULT FALSE,
  is_external        BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (version_id, stage_code)
);
CREATE INDEX IF NOT EXISTS ix_wf_stage_ver ON workflow_stage(version_id, stage_order);

CREATE TABLE IF NOT EXISTS workflow_transition (
  id                              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id                      UUID NOT NULL REFERENCES workflow_definition_version(id) ON DELETE CASCADE,
  action_code                     VARCHAR(80) NOT NULL,
  action_label                    VARCHAR(160) NOT NULL,
  from_stage_code                 VARCHAR(80) NOT NULL,
  to_stage_code                   VARCHAR(80) NOT NULL,
  to_canonical_status             VARCHAR(60) NOT NULL,
  required_roles                  JSONB NOT NULL DEFAULT '[]'::jsonb,
  required_permissions            JSONB NOT NULL DEFAULT '[]'::jsonb,
  required_evidence               JSONB NOT NULL DEFAULT '[]'::jsonb,
  require_reason                  BOOLEAN NOT NULL DEFAULT FALSE,
  require_decision_ref            BOOLEAN NOT NULL DEFAULT FALSE,
  sod_disallowed_previous_stages  JSONB NOT NULL DEFAULT '[]'::jsonb,
  allowed_sources                 JSONB NOT NULL DEFAULT '["PORTAL","INTEGRATION_API","MANUAL_AUTHORIZED"]'::jsonb,
  button_tone                     VARCHAR(30) DEFAULT 'primary',
  UNIQUE (version_id, from_stage_code, action_code)
);
CREATE INDEX IF NOT EXISTS ix_wf_trans_ver ON workflow_transition(version_id, from_stage_code);

ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS workflow_definition_id UUID REFERENCES workflow_definition(id);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS workflow_version_id UUID REFERENCES workflow_definition_version(id);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS workflow_mode VARCHAR(40) NOT NULL DEFAULT 'INTERNAL_NGELP';
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS canonical_status VARCHAR(60);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS issuer_stage VARCHAR(80);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS issuer_stage_status VARCHAR(40) DEFAULT 'ACTIVE';
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS stage_actors JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS external_reference VARCHAR(120);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS last_issuer_event_seq BIGINT NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS ix_app_canonical_status ON guarantee_application(canonical_status);
CREATE INDEX IF NOT EXISTS ix_app_issuer_stage ON guarantee_application(issuer_institution_id, issuer_stage);

-- Backfill canonical_status and issuer_stage for pre-existing applications
UPDATE guarantee_application
SET
  canonical_status = CASE
    WHEN status IN ('DRAFT','SUBMITTED','ROUTED_TO_ISSUER','ISSUER_ACKNOWLEDGED','ISSUER_APPROVED','ISSUER_REJECTED','PENDING_ISSUANCE_CONFIRMATION','ISSUER_CONFIRMED','PENDING_REGISTRY_VALIDATION','REGISTRY_EXCEPTION','REGISTERED','DELIVERED_TO_BENEFICIARY','WITHDRAWN','CANCELLED','EXPIRED_UNISSUED','CLOSED')
      THEN status
    WHEN status IN ('RETURNED_TO_APPLICANT','MORE_INFORMATION_REQUIRED')
      THEN 'ISSUER_INFORMATION_REQUIRED'
    WHEN status IN ('PENDING_APPROVER','APPROVER_IN_REVIEW')
      THEN 'ISSUER_DECISION_PENDING'
    WHEN status IN ('APPROVED','PENDING_SIGNATURE')
      THEN 'PENDING_ISSUANCE_CONFIRMATION'
    WHEN status = 'ISSUED'
      THEN 'REGISTERED'
    WHEN status = 'REJECTED'
      THEN 'ISSUER_REJECTED'
    ELSE 'ISSUER_PROCESSING'
  END,
  issuer_stage = COALESCE(issuer_stage, status)
WHERE canonical_status IS NULL OR issuer_stage IS NULL;

CREATE TABLE IF NOT EXISTS issuer_workflow_event (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id  UUID NOT NULL REFERENCES institution(id) ON DELETE CASCADE,
  application_id  UUID NOT NULL REFERENCES guarantee_application(id) ON DELETE CASCADE,
  event_id        VARCHAR(120) NOT NULL,
  correlation_id  VARCHAR(80) NOT NULL,
  source_channel  VARCHAR(40) NOT NULL, -- INTEGRATION_API | SANDBOX_ADAPTER | MANUAL_AUTHORIZED | PORTAL
  event_type      VARCHAR(80) NOT NULL,
  event_seq       BIGINT,
  issuer_stage    VARCHAR(80) NOT NULL,
  canonical_status VARCHAR(60) NOT NULL,
  auth_result     VARCHAR(40) NOT NULL DEFAULT 'AUTHENTICATED',
  auth_method     VARCHAR(60),
  payload_hash    VARCHAR(64) NOT NULL,
  evidence_refs   JSONB NOT NULL DEFAULT '[]'::jsonb,
  raw_payload     JSONB NOT NULL DEFAULT '{}'::jsonb,
  issuer_event_at TIMESTAMPTZ NOT NULL,
  processed_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (institution_id, event_id)
);
CREATE INDEX IF NOT EXISTS ix_issuer_wf_evt_app ON issuer_workflow_event(application_id, processed_at DESC);
