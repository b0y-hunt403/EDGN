-- Migration 011: Legal hold, evidence management, dispute workflow extension,
-- and judicial-case referral references.
--
-- Design notes:
--  * This migration extends the existing dispute/document tables. It does not duplicate
--    document storage or dispute records.
--  * Judicial cases are internal references to an external court matter. No court
--    decision, order, or outcome is fabricated by NDGP.
--  * Legal holds are append-only in history: every transition is written to
--    legal_hold_event and the immutable audit_event chain.

CREATE SEQUENCE IF NOT EXISTS seq_legal_hold START WITH 1001 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_evidence START WITH 1001 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS seq_judicial_case START WITH 1001 INCREMENT BY 1;

-- ---------------------------------------------------------------------------
-- Legal holds
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS legal_hold (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference             VARCHAR(50) UNIQUE NOT NULL,
  guarantee_id          UUID NOT NULL REFERENCES guarantee(id) ON DELETE RESTRICT,
  claim_id              UUID REFERENCES claim(id) ON DELETE RESTRICT,
  dispute_id            UUID REFERENCES dispute(id) ON DELETE RESTRICT,
  judicial_case_id      UUID,
  issuer_institution_id UUID NOT NULL REFERENCES institution(id) ON DELETE RESTRICT,
  reason                VARCHAR(2000) NOT NULL,
  hold_type             VARCHAR(40) NOT NULL DEFAULT 'COURT_ORDER',
  requesting_authority  VARCHAR(250) NOT NULL,
  authority_reference   VARCHAR(160),
  requested_by_user_id  UUID NOT NULL REFERENCES platform_user(id),
  approved_by_user_id   UUID REFERENCES platform_user(id),
  released_by_user_id   UUID REFERENCES platform_user(id),
  effective_date        DATE NOT NULL,
  review_date           DATE,
  expiry_date           DATE,
  status                VARCHAR(30) NOT NULL DEFAULT 'DRAFT',
  approved_at           TIMESTAMPTZ,
  release_requested_at  TIMESTAMPTZ,
  release_requested_by  UUID REFERENCES platform_user(id),
  release_reason        VARCHAR(2000),
  released_at           TIMESTAMPTZ,
  last_reviewed_at      TIMESTAMPTZ,
  last_review_notes     VARCHAR(2000),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_legal_hold_status CHECK (status IN (
    'DRAFT','PENDING_APPROVAL','ACTIVE','UNDER_REVIEW',
    'RELEASE_REQUESTED','RELEASED','REJECTED'
  )),
  CONSTRAINT ck_legal_hold_dates CHECK (
    expiry_date IS NULL OR expiry_date >= effective_date
  ),
  CONSTRAINT ck_legal_hold_review CHECK (
    review_date IS NULL OR review_date >= effective_date
  )
);
CREATE INDEX IF NOT EXISTS ix_legal_hold_guarantee ON legal_hold(guarantee_id, status);
CREATE INDEX IF NOT EXISTS ix_legal_hold_claim ON legal_hold(claim_id);
CREATE INDEX IF NOT EXISTS ix_legal_hold_dispute ON legal_hold(dispute_id);
CREATE INDEX IF NOT EXISTS ix_legal_hold_issuer ON legal_hold(issuer_institution_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_legal_hold_status ON legal_hold(status, created_at DESC);
-- Only one hold can be legally effective for a guarantee at a time.
CREATE UNIQUE INDEX IF NOT EXISTS ux_legal_hold_active_guarantee
  ON legal_hold(guarantee_id)
  WHERE status IN ('ACTIVE','UNDER_REVIEW','RELEASE_REQUESTED');

CREATE TABLE IF NOT EXISTS legal_hold_event (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_hold_id  UUID NOT NULL REFERENCES legal_hold(id) ON DELETE CASCADE,
  action         VARCHAR(60) NOT NULL,
  from_status    VARCHAR(30),
  to_status      VARCHAR(30),
  actor_user_id  UUID REFERENCES platform_user(id),
  reason         VARCHAR(2000),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_legal_hold_event_hold ON legal_hold_event(legal_hold_id, created_at ASC);

-- ---------------------------------------------------------------------------
-- Evidence registry
--   Evidence binary content remains in private document storage. evidence_record
--   adds the legal evidence identity, links, retention and access history.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS evidence_record (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference             VARCHAR(50) UNIQUE NOT NULL,
  document_id           UUID NOT NULL UNIQUE REFERENCES document(id) ON DELETE RESTRICT,
  guarantee_id          UUID REFERENCES guarantee(id) ON DELETE RESTRICT,
  claim_id              UUID REFERENCES claim(id) ON DELETE RESTRICT,
  dispute_id            UUID REFERENCES dispute(id) ON DELETE RESTRICT,
  judicial_case_id      UUID,
  legal_hold_id         UUID REFERENCES legal_hold(id) ON DELETE SET NULL,
  issuer_institution_id UUID REFERENCES institution(id) ON DELETE RESTRICT,
  category              VARCHAR(80) NOT NULL,
  title                 VARCHAR(250) NOT NULL,
  description           VARCHAR(2000),
  status                VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  retention_until       DATE,
  registered_by_user_id UUID NOT NULL REFERENCES platform_user(id),
  voided_by_user_id     UUID REFERENCES platform_user(id),
  void_reason           VARCHAR(1000),
  voided_at             TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_evidence_status CHECK (status IN ('ACTIVE','VOID')),
  CONSTRAINT ck_evidence_link CHECK (
    guarantee_id IS NOT NULL OR claim_id IS NOT NULL OR dispute_id IS NOT NULL OR judicial_case_id IS NOT NULL
  )
);
CREATE INDEX IF NOT EXISTS ix_evidence_guarantee ON evidence_record(guarantee_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_evidence_claim ON evidence_record(claim_id);
CREATE INDEX IF NOT EXISTS ix_evidence_dispute ON evidence_record(dispute_id);
CREATE INDEX IF NOT EXISTS ix_evidence_hold ON evidence_record(legal_hold_id);
CREATE INDEX IF NOT EXISTS ix_evidence_issuer ON evidence_record(issuer_institution_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_evidence_status ON evidence_record(status, created_at DESC);

CREATE TABLE IF NOT EXISTS evidence_access_log (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evidence_id       UUID NOT NULL REFERENCES evidence_record(id) ON DELETE CASCADE,
  document_id       UUID NOT NULL REFERENCES document(id) ON DELETE CASCADE,
  actor_user_id     UUID REFERENCES platform_user(id),
  actor_institution_id UUID REFERENCES institution(id),
  action            VARCHAR(40) NOT NULL,
  outcome           VARCHAR(20) NOT NULL DEFAULT 'ALLOWED',
  detail            VARCHAR(1000),
  ip_address        VARCHAR(80),
  user_agent        VARCHAR(500),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_evidence_access_evidence ON evidence_access_log(evidence_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_evidence_access_actor ON evidence_access_log(actor_user_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- Judicial case references (court integration is external and not implemented)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS judicial_case (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference             VARCHAR(50) UNIQUE NOT NULL,
  court_case_number     VARCHAR(120),
  court_name            VARCHAR(250) NOT NULL,
  case_type             VARCHAR(80) NOT NULL DEFAULT 'CIVIL',
  guarantee_id          UUID NOT NULL REFERENCES guarantee(id) ON DELETE RESTRICT,
  claim_id              UUID REFERENCES claim(id) ON DELETE RESTRICT,
  dispute_id            UUID REFERENCES dispute(id) ON DELETE RESTRICT,
  issuer_institution_id UUID NOT NULL REFERENCES institution(id) ON DELETE RESTRICT,
  status                VARCHAR(40) NOT NULL DEFAULT 'REFERRED',
  external_reference    VARCHAR(160),
  filing_date           DATE,
  notes                 VARCHAR(2000),
  created_by_user_id    UUID NOT NULL REFERENCES platform_user(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_judicial_case_status CHECK (status IN ('REFERRED','ACKNOWLEDGED','CLOSED'))
);
CREATE INDEX IF NOT EXISTS ix_judicial_case_guarantee ON judicial_case(guarantee_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_judicial_case_dispute ON judicial_case(dispute_id);
CREATE INDEX IF NOT EXISTS ix_judicial_case_issuer ON judicial_case(issuer_institution_id, created_at DESC);

ALTER TABLE legal_hold
  DROP CONSTRAINT IF EXISTS fk_legal_hold_judicial_case;
ALTER TABLE legal_hold
  ADD CONSTRAINT fk_legal_hold_judicial_case
  FOREIGN KEY (judicial_case_id) REFERENCES judicial_case(id) ON DELETE RESTRICT;

ALTER TABLE evidence_record
  DROP CONSTRAINT IF EXISTS fk_evidence_judicial_case;
ALTER TABLE evidence_record
  ADD CONSTRAINT fk_evidence_judicial_case
  FOREIGN KEY (judicial_case_id) REFERENCES judicial_case(id) ON DELETE RESTRICT;

-- ---------------------------------------------------------------------------
-- Dispute workflow extensions
-- ---------------------------------------------------------------------------
ALTER TABLE dispute ADD COLUMN IF NOT EXISTS response_deadline TIMESTAMPTZ;
ALTER TABLE dispute ADD COLUMN IF NOT EXISTS response_submitted_at TIMESTAMPTZ;
ALTER TABLE dispute ADD COLUMN IF NOT EXISTS escalated_at TIMESTAMPTZ;
ALTER TABLE dispute ADD COLUMN IF NOT EXISTS escalation_reason VARCHAR(2000);
ALTER TABLE dispute ADD COLUMN IF NOT EXISTS judicial_case_id UUID REFERENCES judicial_case(id) ON DELETE SET NULL;
ALTER TABLE dispute ADD COLUMN IF NOT EXISTS court_referred_at TIMESTAMPTZ;
ALTER TABLE dispute ADD COLUMN IF NOT EXISTS legal_hold_id UUID REFERENCES legal_hold(id) ON DELETE SET NULL;
ALTER TABLE dispute ADD COLUMN IF NOT EXISTS closure_reason VARCHAR(2000);
CREATE INDEX IF NOT EXISTS ix_dispute_assigned ON dispute(assigned_to_user_id, status);
CREATE INDEX IF NOT EXISTS ix_dispute_jurisdiction ON dispute(judicial_case_id);

CREATE TABLE IF NOT EXISTS dispute_party (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dispute_id      UUID NOT NULL REFERENCES dispute(id) ON DELETE CASCADE,
  party_role      VARCHAR(40) NOT NULL,
  institution_id  UUID REFERENCES institution(id) ON DELETE SET NULL,
  user_id         UUID REFERENCES platform_user(id) ON DELETE SET NULL,
  display_name    VARCHAR(250) NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_dispute_party_dispute ON dispute_party(dispute_id);
CREATE UNIQUE INDEX IF NOT EXISTS ux_dispute_party_role_institution
  ON dispute_party(dispute_id, party_role, institution_id)
  WHERE institution_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS dispute_status_history (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dispute_id     UUID NOT NULL REFERENCES dispute(id) ON DELETE CASCADE,
  from_status    VARCHAR(40),
  to_status      VARCHAR(40) NOT NULL,
  actor_user_id  UUID REFERENCES platform_user(id),
  reason         VARCHAR(2000),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_dispute_status_history ON dispute_status_history(dispute_id, created_at ASC);

-- Preserve history for existing disputes.
INSERT INTO dispute_status_history (dispute_id, from_status, to_status, reason, created_at)
SELECT d.id, NULL, d.status, 'Backfilled from existing dispute record', d.created_at
FROM dispute d
WHERE NOT EXISTS (
  SELECT 1 FROM dispute_status_history h WHERE h.dispute_id = d.id
);
