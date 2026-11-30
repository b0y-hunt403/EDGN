-- Migration 007: Workflow State Machine, Institution Onboarding, Invitations, Delegations,
-- Branch Memberships, Authoritative Issuance Confirmation, and National Guarantee Registry

-- 1. Concurrency-safe, non-reusable reference sequences
CREATE SEQUENCE IF NOT EXISTS seq_ng_app_ref START WITH 1001 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_ng_guar_ref START WITH 1001 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_ng_verif_ref START WITH 1001 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_ng_conf_ref START WITH 1001 INCREMENT BY 1;

-- 2. Institution onboarding history & branch memberships & invitations & delegations
ALTER TABLE institution ADD COLUMN IF NOT EXISTS onboarding_status VARCHAR(40) NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE institution ADD COLUMN IF NOT EXISTS approved_by_user_id UUID REFERENCES platform_user(id);
ALTER TABLE institution ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS institution_onboarding_event (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institution(id) ON DELETE CASCADE,
  from_stage     VARCHAR(40),
  to_stage       VARCHAR(40) NOT NULL,
  actor_user_id  UUID REFERENCES platform_user(id),
  actor_email    VARCHAR(254),
  note           VARCHAR(1000),
  checklist_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  correlation_id VARCHAR(80),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_inst_onboarding_evt ON institution_onboarding_event(institution_id, created_at DESC);

CREATE TABLE IF NOT EXISTS user_invitation (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id      UUID NOT NULL REFERENCES institution(id) ON DELETE CASCADE,
  email               VARCHAR(254) NOT NULL,
  full_name           VARCHAR(200) NOT NULL,
  job_title           VARCHAR(120),
  phone               VARCHAR(40),
  role_code           VARCHAR(60) NOT NULL,
  branch_id           UUID REFERENCES institution_branch(id) ON DELETE SET NULL,
  token_hash          VARCHAR(128) UNIQUE NOT NULL,
  status              VARCHAR(30) NOT NULL DEFAULT 'INVITED', -- INVITED | INVITATION_ACCEPTED | ACTIVE | EXPIRED | REVOKED
  invited_by_user_id  UUID REFERENCES platform_user(id),
  accepted_by_user_id UUID REFERENCES platform_user(id),
  expires_at          TIMESTAMPTZ NOT NULL,
  accepted_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_user_invitation_inst ON user_invitation(institution_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_user_invitation_email ON user_invitation(lower(email));

CREATE TABLE IF NOT EXISTS branch_membership (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  branch_id      UUID NOT NULL REFERENCES institution_branch(id) ON DELETE CASCADE,
  institution_id UUID NOT NULL REFERENCES institution(id) ON DELETE CASCADE,
  branch_role    VARCHAR(60) NOT NULL DEFAULT 'BRANCH_MEMBER', -- BRANCH_ADMIN | BRANCH_MANAGER | BRANCH_MEMBER
  is_primary     BOOLEAN NOT NULL DEFAULT FALSE,
  status         VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  assigned_by    UUID REFERENCES platform_user(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, branch_id)
);
CREATE INDEX IF NOT EXISTS ix_branch_membership_branch ON branch_membership(branch_id);
CREATE INDEX IF NOT EXISTS ix_branch_membership_user ON branch_membership(user_id);

CREATE TABLE IF NOT EXISTS user_delegation (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id    UUID NOT NULL REFERENCES institution(id) ON DELETE CASCADE,
  delegator_user_id UUID NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  delegate_user_id  UUID NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  role_code         VARCHAR(60) NOT NULL,
  branch_id         UUID REFERENCES institution_branch(id) ON DELETE SET NULL,
  max_amount        NUMERIC(18,2),
  currency          VARCHAR(3) NOT NULL DEFAULT 'ETB',
  valid_from        TIMESTAMPTZ NOT NULL,
  valid_to          TIMESTAMPTZ NOT NULL,
  status            VARCHAR(30) NOT NULL DEFAULT 'ACTIVE', -- ACTIVE | REVOKED | EXPIRED
  reason            VARCHAR(500) NOT NULL,
  created_by        UUID REFERENCES platform_user(id),
  revoked_by        UUID REFERENCES platform_user(id),
  revoked_at        TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_user_delegation_inst ON user_delegation(institution_id, status);
CREATE INDEX IF NOT EXISTS ix_user_delegation_delegate ON user_delegation(delegate_user_id, status);

-- Versioned approval matrix governance
ALTER TABLE approval_matrix ADD COLUMN IF NOT EXISTS version_no INT NOT NULL DEFAULT 1;
ALTER TABLE approval_matrix ADD COLUMN IF NOT EXISTS effective_from DATE NOT NULL DEFAULT CURRENT_DATE;
ALTER TABLE approval_matrix ADD COLUMN IF NOT EXISTS effective_to DATE;
ALTER TABLE approval_matrix ADD COLUMN IF NOT EXISTS approved_by_user_id UUID REFERENCES platform_user(id);
ALTER TABLE approval_matrix ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;

-- 3. Application workflow separation, optimistic concurrency, Bid Guarantee fields & immutable events
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS version INT NOT NULL DEFAULT 1;
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS issuer_decision_status VARCHAR(40) NOT NULL DEFAULT 'PENDING';
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS issuance_confirmation_status VARCHAR(40) NOT NULL DEFAULT 'NOT_STARTED';
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS registry_status VARCHAR(40) NOT NULL DEFAULT 'NOT_REGISTERED';
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS delivery_status VARCHAR(40) NOT NULL DEFAULT 'NOT_DELIVERED';
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES institution_branch(id);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS assigned_to_user_id UUID REFERENCES platform_user(id);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS procurement_authority VARCHAR(250);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS bid_closing_date DATE;
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS prescribed_form VARCHAR(160);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS beneficiary_tin VARCHAR(60);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS beneficiary_contact_email VARCHAR(254);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS applicant_rep_name VARCHAR(200);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS applicant_rep_email VARCHAR(254);
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS routed_at TIMESTAMPTZ;
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS acknowledged_by_issuer_at TIMESTAMPTZ;
ALTER TABLE guarantee_application ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ;

ALTER TABLE application_review ADD COLUMN IF NOT EXISTS internal_only BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS application_event (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id       UUID NOT NULL REFERENCES guarantee_application(id) ON DELETE CASCADE,
  actor_user_id        UUID REFERENCES platform_user(id),
  actor_name           VARCHAR(200) NOT NULL,
  actor_role           VARCHAR(60) NOT NULL,
  actor_institution_id UUID REFERENCES institution(id),
  event_type           VARCHAR(80) NOT NULL,
  from_status          VARCHAR(40),
  to_status            VARCHAR(40) NOT NULL,
  summary              VARCHAR(1000) NOT NULL,
  internal_only        BOOLEAN NOT NULL DEFAULT FALSE,
  metadata             JSONB NOT NULL DEFAULT '{}'::jsonb,
  correlation_id       VARCHAR(80),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_app_event_app ON application_event(application_id, created_at ASC);

CREATE OR REPLACE FUNCTION prevent_immutable_row_mutation()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'NGELP immutable history table (%) rejects UPDATE and DELETE', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_app_event_immutable ON application_event;
CREATE TRIGGER trg_app_event_immutable
  BEFORE UPDATE OR DELETE ON application_event
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_row_mutation();

-- 4. Authoritative Issuance Confirmation & National Guarantee Registry
CREATE TABLE IF NOT EXISTS issuance_confirmation (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference               VARCHAR(50) UNIQUE NOT NULL,
  application_id          UUID NOT NULL REFERENCES guarantee_application(id) ON DELETE CASCADE,
  institution_id          UUID NOT NULL REFERENCES institution(id),
  issuer_instrument_ref   VARCHAR(100) NOT NULL,
  confirmation_id         VARCHAR(120) NOT NULL,
  source_channel          VARCHAR(40) NOT NULL DEFAULT 'SANDBOX_ADAPTER', -- INTEGRATION_API | SANDBOX_ADAPTER | AUTHORIZED_MANUAL_EXCEPTION
  applicant_name          VARCHAR(250) NOT NULL,
  beneficiary_name        VARCHAR(250) NOT NULL,
  product_code            VARCHAR(60),
  amount                  NUMERIC(18,2) NOT NULL,
  currency                VARCHAR(3) NOT NULL DEFAULT 'ETB',
  effective_date          DATE NOT NULL,
  expiry_date             DATE NOT NULL,
  signed_document_id      UUID REFERENCES document(id),
  signed_artifact_ref     VARCHAR(300),
  document_digest         VARCHAR(64) NOT NULL,
  signature_evidence      JSONB NOT NULL DEFAULT '{}'::jsonb,
  auth_evidence           JSONB NOT NULL DEFAULT '{}'::jsonb,
  validation_status       VARCHAR(40) NOT NULL DEFAULT 'PENDING_VALIDATION', -- PENDING_VALIDATION | VALIDATED | QUARANTINED | REJECTED
  validation_errors       JSONB NOT NULL DEFAULT '[]'::jsonb,
  correlation_id          VARCHAR(80),
  idempotency_key         VARCHAR(120),
  confirmed_by_user_id    UUID REFERENCES platform_user(id),
  issuer_event_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  received_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  validated_at            TIMESTAMPTZ,
  UNIQUE (institution_id, confirmation_id)
);
CREATE INDEX IF NOT EXISTS ix_issuance_conf_app ON issuance_confirmation(application_id);
CREATE INDEX IF NOT EXISTS ix_issuance_conf_inst ON issuance_confirmation(institution_id, received_at DESC);

ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS registry_status VARCHAR(40) NOT NULL DEFAULT 'REGISTERED';
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS lifecycle_status VARCHAR(40) NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS delivery_status VARCHAR(40) NOT NULL DEFAULT 'DELIVERED';
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS issuance_confirmation_id UUID REFERENCES issuance_confirmation(id);
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS signed_document_id UUID REFERENCES document(id);
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS rule_version_id UUID REFERENCES product_rule_version(id);
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ;
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS receipt_acknowledged_at TIMESTAMPTZ;
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS receipt_acknowledged_by UUID REFERENCES platform_user(id);
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ;
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS terms_accepted_by UUID REFERENCES platform_user(id);
ALTER TABLE guarantee ADD COLUMN IF NOT EXISTS terms_acceptance_note VARCHAR(500);

CREATE UNIQUE INDEX IF NOT EXISTS ux_guarantee_issuer_inst_ref
  ON guarantee(issuer_institution_id, upper(issuer_guarantee_number))
  WHERE issuer_guarantee_number IS NOT NULL AND registry_status <> 'QUARANTINED';

CREATE TABLE IF NOT EXISTS registry_event (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guarantee_id         UUID NOT NULL REFERENCES guarantee(id) ON DELETE CASCADE,
  actor_user_id        UUID REFERENCES platform_user(id),
  actor_name           VARCHAR(200) NOT NULL,
  actor_role           VARCHAR(60) NOT NULL,
  event_type           VARCHAR(80) NOT NULL,
  from_registry_status VARCHAR(40),
  to_registry_status   VARCHAR(40),
  summary              VARCHAR(1000) NOT NULL,
  metadata             JSONB NOT NULL DEFAULT '{}'::jsonb,
  correlation_id       VARCHAR(80),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_registry_event_guar ON registry_event(guarantee_id, created_at ASC);

DROP TRIGGER IF EXISTS trg_registry_event_immutable ON registry_event;
CREATE TRIGGER trg_registry_event_immutable
  BEFORE UPDATE OR DELETE ON registry_event
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_row_mutation();

CREATE TABLE IF NOT EXISTS guarantee_supersession (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guarantee_id             UUID NOT NULL REFERENCES guarantee(id) ON DELETE CASCADE,
  superseded_version_no    INT NOT NULL,
  superseding_version_no   INT NOT NULL,
  reason                   VARCHAR(1000) NOT NULL,
  issuance_confirmation_id UUID REFERENCES issuance_confirmation(id),
  created_by_user_id       UUID REFERENCES platform_user(id),
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Preserve immutability on guarantee_version as well
DROP TRIGGER IF EXISTS trg_guarantee_version_immutable ON guarantee_version;
CREATE TRIGGER trg_guarantee_version_immutable
  BEFORE UPDATE OR DELETE ON guarantee_version
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_row_mutation();
