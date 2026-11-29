-- ---------------------------------------------------------------------------
-- V2: tenant root - institutions, authorized contacts and per-institution
-- product activation (SRS 2.5, 4.2, 9.3).
-- ---------------------------------------------------------------------------

CREATE TABLE institution (
  id                    UUID PRIMARY KEY,
  code                  VARCHAR(40)  NOT NULL,
  legal_name            VARCHAR(250) NOT NULL,
  trading_name          VARCHAR(250),
  institution_type      VARCHAR(30)  NOT NULL,
  status                VARCHAR(30)  NOT NULL DEFAULT 'DRAFT',
  registration_number   VARCHAR(80),
  licence_reference     VARCHAR(120),
  licence_valid_until   DATE,
  country_code          VARCHAR(3)   NOT NULL DEFAULT 'ETH',
  region                VARCHAR(80),
  city                  VARCHAR(120),
  address               VARCHAR(400),
  contact_email         VARCHAR(254),
  contact_phone         VARCHAR(40),
  integration_base_url  VARCHAR(400),
  integration_status    VARCHAR(30),
  data_sharing_scope    VARCHAR(1000),
  activated_at          TIMESTAMPTZ,
  suspended_at          TIMESTAMPTZ,
  status_reason         VARCHAR(400),
  row_version           BIGINT       NOT NULL DEFAULT 0,
  created_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_by            VARCHAR(120),
  updated_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_by            VARCHAR(120),
  correlation_id        VARCHAR(64),
  CONSTRAINT ux_institution_code UNIQUE (code),
  CONSTRAINT ck_institution_type CHECK (institution_type IN
      ('ISSUER','APPLICANT_ORGANIZATION','BENEFICIARY','REGULATOR','PLATFORM_OPERATOR')),
  CONSTRAINT ck_institution_status CHECK (status IN
      ('DRAFT','PENDING_VERIFICATION','VERIFIED','ACTIVE','SUSPENDED','TERMINATED')),
  CONSTRAINT ck_institution_country CHECK (country_code ~ '^[A-Z]{3}$')
);
CREATE INDEX ix_institution_status ON institution(status);
CREATE INDEX ix_institution_type ON institution(institution_type);

CREATE TRIGGER trg_institution_touch BEFORE INSERT ON institution
  FOR EACH ROW EXECUTE FUNCTION ngep_touch_audit();

CREATE TABLE institution_contact (
  id                    UUID PRIMARY KEY,
  institution_id        UUID         NOT NULL REFERENCES institution(id),
  full_name             VARCHAR(200) NOT NULL,
  position              VARCHAR(120),
  email                 VARCHAR(254) NOT NULL,
  phone                 VARCHAR(40),
  contact_role          VARCHAR(40)  NOT NULL DEFAULT 'GENERAL',
  authorized_signatory  BOOLEAN      NOT NULL DEFAULT FALSE,
  active                BOOLEAN      NOT NULL DEFAULT TRUE,
  revoked_at            TIMESTAMPTZ,
  row_version           BIGINT       NOT NULL DEFAULT 0,
  created_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_by            VARCHAR(120),
  updated_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_by            VARCHAR(120),
  correlation_id        VARCHAR(64),
  CONSTRAINT ck_institution_contact_role CHECK (contact_role IN
      ('GENERAL','ONBOARDING_OFFICER','PRODUCT_OFFICER','OPERATIONS','TECHNICAL_INTEGRATION','SIGNATORY','FINANCE'))
);
CREATE INDEX ix_institution_contact_institution ON institution_contact(institution_id);
CREATE INDEX ix_institution_contact_email ON institution_contact(email);
CREATE UNIQUE INDEX ux_institution_contact_active_email
  ON institution_contact(institution_id, lower(email)) WHERE active;

CREATE TRIGGER trg_institution_contact_touch BEFORE INSERT ON institution_contact
  FOR EACH ROW EXECUTE FUNCTION ngep_touch_audit();

CREATE TABLE institution_product_activation (
  id                    UUID PRIMARY KEY,
  institution_id        UUID         NOT NULL REFERENCES institution(id),
  product_id            UUID         NOT NULL,
  product_version_id    UUID,
  eligible              BOOLEAN      NOT NULL DEFAULT FALSE,
  active                BOOLEAN      NOT NULL DEFAULT FALSE,
  approved_by           VARCHAR(160),
  approved_at           TIMESTAMPTZ,
  evidence_reference    VARCHAR(250),
  decision_reason       VARCHAR(500),
  row_version           BIGINT       NOT NULL DEFAULT 0,
  created_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_by            VARCHAR(120),
  updated_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_by            VARCHAR(120),
  correlation_id        VARCHAR(64)
);
CREATE INDEX ix_upa_institution ON institution_product_activation(institution_id);
CREATE UNIQUE INDEX ux_upa_institution_product_version
  ON institution_product_activation(institution_id, product_id, product_version_id);

CREATE TRIGGER trg_upa_touch BEFORE INSERT ON institution_product_activation
  FOR EACH ROW EXECUTE FUNCTION ngep_touch_audit();