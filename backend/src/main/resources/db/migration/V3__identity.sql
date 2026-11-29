-- ---------------------------------------------------------------------------
-- V3: identity, roles, permissions and time-bounded role grants
-- (SRS 4.1, 9.2, 7.1). No credential material is stored here: passwords and
-- client secrets remain owned by the identity provider (Keycloak).
-- ---------------------------------------------------------------------------

CREATE TABLE app_permission (
  code        VARCHAR(80) PRIMARY KEY,
  description VARCHAR(400),
  sensitive   BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE app_role (
  code                VARCHAR(60) PRIMARY KEY,
  name                VARCHAR(120) NOT NULL,
  description         VARCHAR(400),
  scope               VARCHAR(20) NOT NULL DEFAULT 'INSTITUTION',
  institution_scoped  BOOLEAN     NOT NULL DEFAULT TRUE,
  CONSTRAINT ck_app_role_scope CHECK (scope IN ('PLATFORM','INSTITUTION'))
);

CREATE TABLE role_permission (
  role_code       VARCHAR(60) NOT NULL REFERENCES app_role(code) ON DELETE CASCADE,
  permission_code VARCHAR(80) NOT NULL REFERENCES app_permission(code) ON DELETE CASCADE,
  PRIMARY KEY (role_code, permission_code)
);

CREATE TABLE platform_user (
  id                 UUID PRIMARY KEY,
  identity_subject   VARCHAR(190) NOT NULL,
  email              VARCHAR(254) NOT NULL,
  full_name          VARCHAR(200),
  job_title          VARCHAR(120),
  phone              VARCHAR(40),
  status             VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE',
  last_login_at      TIMESTAMPTZ,
  suspended_at       TIMESTAMPTZ,
  revoked_at         TIMESTAMPTZ,
  status_reason      VARCHAR(400),
  identity_provider  VARCHAR(120),
  row_version        BIGINT       NOT NULL DEFAULT 0,
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_by         VARCHAR(120),
  updated_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_by         VARCHAR(120),
  correlation_id     VARCHAR(64),
  CONSTRAINT ux_platform_user_subject UNIQUE (identity_subject),
  CONSTRAINT ck_platform_user_status CHECK (status IN ('PENDING','ACTIVE','SUSPENDED','REVOKED'))
);
CREATE INDEX ix_platform_user_email ON platform_user(lower(email));
CREATE TRIGGER trg_platform_user_touch BEFORE INSERT ON platform_user
  FOR EACH ROW EXECUTE FUNCTION ngep_touch_audit();

CREATE TABLE user_role_assignment (
  id              UUID PRIMARY KEY,
  user_id         UUID         NOT NULL REFERENCES platform_user(id),
  institution_id  UUID         REFERENCES institution(id),
  role_code       VARCHAR(60)  NOT NULL REFERENCES app_role(code),
  status          VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE',
  valid_from      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  valid_until     TIMESTAMPTZ,
  granted_by      VARCHAR(160) NOT NULL,
  granted_reason  VARCHAR(400),
  revoked_by      VARCHAR(160),
  revoked_at      TIMESTAMPTZ,
  row_version     BIGINT       NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_by      VARCHAR(120),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_by      VARCHAR(120),
  correlation_id  VARCHAR(64),
  CONSTRAINT ck_ura_status CHECK (status IN ('ACTIVE','REVOKED','EXPIRED'))
);
CREATE INDEX ix_ura_user ON user_role_assignment(user_id);
CREATE INDEX ix_ura_user_institution ON user_role_assignment(user_id, institution_id);
CREATE TRIGGER trg_ura_touch BEFORE INSERT ON user_role_assignment
  FOR EACH ROW EXECUTE FUNCTION ngep_touch_audit();