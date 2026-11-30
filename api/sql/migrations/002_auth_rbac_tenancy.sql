-- Migration 002: RBAC, Permissions, Institutional Memberships, Sessions, MFA, Reset & Verification, Onboarding

CREATE TABLE IF NOT EXISTS role (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code           VARCHAR(60) UNIQUE NOT NULL,
  name           VARCHAR(120) NOT NULL,
  description    VARCHAR(400),
  scope_type     VARCHAR(30) NOT NULL, -- PLATFORM | INSTITUTION | SERVICE
  is_privileged  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS permission (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code        VARCHAR(100) UNIQUE NOT NULL,
  module      VARCHAR(60) NOT NULL,
  action      VARCHAR(60) NOT NULL,
  description VARCHAR(300),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS role_permission (
  role_id       UUID NOT NULL REFERENCES role(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES permission(id) ON DELETE CASCADE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS institutional_membership (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  institution_id UUID NOT NULL REFERENCES institution(id) ON DELETE CASCADE,
  tenant_id      UUID REFERENCES tenant(id),
  role_id        UUID NOT NULL REFERENCES role(id),
  status         VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  is_primary     BOOLEAN NOT NULL DEFAULT TRUE,
  delegated_by   UUID REFERENCES platform_user(id),
  effective_from TIMESTAMPTZ NOT NULL DEFAULT now(),
  effective_to   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, institution_id, role_id)
);
CREATE INDEX IF NOT EXISTS ix_membership_user ON institutional_membership(user_id);
CREATE INDEX IF NOT EXISTS ix_membership_inst ON institutional_membership(institution_id);

CREATE TABLE IF NOT EXISTS user_session (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                UUID NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  institution_id         UUID REFERENCES institution(id),
  refresh_token_hash     VARCHAR(128) UNIQUE NOT NULL,
  family_id              UUID NOT NULL,
  ip_address             VARCHAR(64),
  user_agent             VARCHAR(400),
  mfa_verified           BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at             TIMESTAMPTZ NOT NULL,
  revoked_at             TIMESTAMPTZ,
  replaced_by_session_id UUID REFERENCES user_session(id),
  last_used_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_user_session_user ON user_session(user_id);
CREATE INDEX IF NOT EXISTS ix_user_session_family ON user_session(family_id);

CREATE TABLE IF NOT EXISTS password_reset_token (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              UUID NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  token_hash           VARCHAR(128) UNIQUE NOT NULL,
  delivery_channel     VARCHAR(30) NOT NULL DEFAULT 'EMAIL',
  delivery_destination VARCHAR(254) NOT NULL,
  delivery_status      VARCHAR(30) NOT NULL DEFAULT 'QUEUED',
  expires_at           TIMESTAMPTZ NOT NULL,
  used_at              TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS verification_token (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  channel     VARCHAR(20) NOT NULL DEFAULT 'EMAIL',
  token_hash  VARCHAR(128) UNIQUE NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  verified_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mfa_enrollment (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID UNIQUE NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  method            VARCHAR(30) NOT NULL DEFAULT 'TOTP',
  secret_encrypted  VARCHAR(255) NOT NULL,
  enabled           BOOLEAN NOT NULL DEFAULT FALSE,
  backup_codes_hash TEXT,
  verified_at       TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mfa_challenge (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              UUID NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  challenge_token_hash VARCHAR(128) UNIQUE NOT NULL,
  purpose              VARCHAR(30) NOT NULL DEFAULT 'LOGIN',
  attempts             INT NOT NULL DEFAULT 0,
  expires_at           TIMESTAMPTZ NOT NULL,
  verified_at          TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS institution_onboarding (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institution(id) ON DELETE CASCADE,
  stage          VARCHAR(40) NOT NULL DEFAULT 'REGISTRATION_SUBMITTED',
  checklist_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  submitted_by   UUID REFERENCES platform_user(id),
  reviewed_by    UUID REFERENCES platform_user(id),
  approved_by    UUID REFERENCES platform_user(id),
  decision_note  VARCHAR(1000),
  decided_at     TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_onboarding_inst ON institution_onboarding(institution_id);

CREATE TABLE IF NOT EXISTS institution_branch (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institution(id) ON DELETE CASCADE,
  code           VARCHAR(40) NOT NULL,
  name           VARCHAR(180) NOT NULL,
  city           VARCHAR(120),
  region         VARCHAR(120),
  status         VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (institution_id, code)
);

CREATE TABLE IF NOT EXISTS approval_matrix (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id  UUID NOT NULL REFERENCES institution(id) ON DELETE CASCADE,
  name            VARCHAR(180) NOT NULL,
  guarantee_type  VARCHAR(80) NOT NULL DEFAULT 'ALL',
  min_amount      NUMERIC(18,2) NOT NULL DEFAULT 0,
  max_amount      NUMERIC(18,2),
  currency        VARCHAR(3) NOT NULL DEFAULT 'ETB',
  required_stages VARCHAR(120) NOT NULL DEFAULT 'MAKER,CHECKER,APPROVER,SIGNATORY',
  require_mfa     BOOLEAN NOT NULL DEFAULT TRUE,
  sla_hours       INT NOT NULL DEFAULT 24,
  status          VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sla_rule (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id  UUID NOT NULL REFERENCES institution(id) ON DELETE CASCADE,
  process_type    VARCHAR(60) NOT NULL,
  stage           VARCHAR(60) NOT NULL,
  target_hours    INT NOT NULL DEFAULT 24,
  warning_hours   INT NOT NULL DEFAULT 4,
  escalation_role VARCHAR(60) NOT NULL DEFAULT 'INSTITUTION_ADMIN',
  status          VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS service_api_client (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id     UUID NOT NULL REFERENCES institution(id) ON DELETE CASCADE,
  client_id          VARCHAR(80) UNIQUE NOT NULL,
  client_secret_hash VARCHAR(255) NOT NULL,
  name               VARCHAR(160) NOT NULL,
  scopes             TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  status             VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  rate_limit_rpm     INT NOT NULL DEFAULT 120,
  last_used_at       TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
