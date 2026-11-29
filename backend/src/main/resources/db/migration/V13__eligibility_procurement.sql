-- ---------------------------------------------------------------------------
-- V13: supplier debarment / eligibility registry and procurement references
-- (SRS 4.21, 4.22, 7.1.3, 7.1.4).
--
-- NGELP never originates a debarment. Records are only ever synchronised from an
-- approved authoritative source (FPPA/e-GP, World Bank, AfDB) through a trusted
-- adapter, and every source payload, timestamp and hash is retained.
-- ---------------------------------------------------------------------------

CREATE TABLE debarment_source (
  id                UUID PRIMARY KEY,
  code              VARCHAR(60)  NOT NULL,
  name              VARCHAR(200) NOT NULL,
  source_type       VARCHAR(30)  NOT NULL,
  scope_note        VARCHAR(500),
  trust_reference   VARCHAR(250),
  active            BOOLEAN      NOT NULL DEFAULT TRUE,
  row_version       BIGINT       NOT NULL DEFAULT 0,
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_by        VARCHAR(120),
  updated_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_by        VARCHAR(120),
  correlation_id    VARCHAR(64),
  CONSTRAINT ux_debarment_source_code UNIQUE (code),
  CONSTRAINT ck_debarment_source_type CHECK (source_type IN
      ('ETHIOPIAN_PUBLIC_PROCUREMENT','INTERNATIONAL_MDB','OTHER_APPROVED'))
);
CREATE TRIGGER trg_debarment_source_touch BEFORE INSERT ON debarment_source
  FOR EACH ROW EXECUTE FUNCTION ngep_touch_audit();

CREATE TABLE supplier_eligibility_profile (
  id                   UUID PRIMARY KEY,
  institution_id       UUID         REFERENCES institution(id),
  legal_name           VARCHAR(250) NOT NULL,
  registration_number  VARCHAR(80),
  tax_identifier       VARCHAR(80),
  country_code         VARCHAR(3),
  current_status       VARCHAR(40)  NOT NULL DEFAULT 'NOT_VERIFIED',
  status_source_id     UUID         REFERENCES debarment_source(id),
  last_checked_at      TIMESTAMPTZ,
  last_verified_at     TIMESTAMPTZ,
  row_version          BIGINT       NOT NULL DEFAULT 0,
  created_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_by           VARCHAR(120),
  updated_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_by           VARCHAR(120),
  correlation_id       VARCHAR(64),
  CONSTRAINT ck_eligibility_status CHECK (current_status IN
      ('CLEAR','ACTIVE_DEBARMENT','SUSPENDED_INELIGIBLE','CONDITIONAL','RELEASED_EXPIRED',
       'REVIEW_REQUIRED','UNKNOWN_NOT_VERIFIED'))
);
CREATE INDEX ix_supplier_legal_name ON supplier_eligibility_profile(lower(legal_name));
CREATE INDEX ix_supplier_registration ON supplier_eligibility_profile(registration_number);
CREATE TRIGGER trg_supplier_eligibility_touch BEFORE INSERT ON supplier_eligibility_profile
  FOR EACH ROW EXECUTE FUNCTION ngep_touch_audit();

CREATE TABLE debarment_record (
  id                   UUID PRIMARY KEY,
  source_id            UUID         NOT NULL REFERENCES debarment_source(id),
  source_reference     VARCHAR(200) NOT NULL,
  source_url           VARCHAR(400),
  supplier_profile_id  UUID         REFERENCES supplier_eligibility_profile(id),
  supplier_legal_name  VARCHAR(250) NOT NULL,
  registration_number  VARCHAR(80),
  country_code         VARCHAR(3),
  sanction_type        VARCHAR(80)  NOT NULL,
  scope_note           VARCHAR(500),
  effective_from       DATE         NOT NULL,
  effective_to         DATE,
  status               VARCHAR(40)  NOT NULL,
  evidence_hash        VARCHAR(64),
  payload              JSONB        NOT NULL DEFAULT '{}'::jsonb,
  synchronised_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  row_version          BIGINT       NOT NULL DEFAULT 0,
  created_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_by           VARCHAR(120),
  updated_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_by           VARCHAR(120),
  correlation_id       VARCHAR(64),
  CONSTRAINT ux_debarment_record_source UNIQUE (source_id, source_reference),
  CONSTRAINT ck_debarment_status CHECK (status IN
      ('ACTIVE_DEBARMENT','SUSPENDED_INELIGIBLE','CONDITIONAL','RELEASED_REINSTATED',
       'EXPIRED','UNDER_REVIEW','SUPERSEDED'))
);
CREATE INDEX ix_debarment_supplier ON debarment_record(supplier_profile_id);
CREATE INDEX ix_debarment_status ON debarment_record(status);
CREATE TRIGGER trg_debarment_record_touch BEFORE INSERT ON debarment_record
  FOR EACH ROW EXECUTE FUNCTION ngep_touch_audit();

-- Authoritative source records are append-only: corrections create a new version.
CREATE TRIGGER trg_debarment_record_immutable BEFORE UPDATE OR DELETE ON debarment_record
  FOR EACH ROW EXECUTE FUNCTION ngep_reject_immutable_change();

CREATE TABLE eligibility_check (
  id                  UUID PRIMARY KEY,
  institution_id      UUID         NOT NULL,
  supplier_profile_id UUID         REFERENCES supplier_eligibility_profile(id),
  application_id      UUID         REFERENCES guarantee_application(id),
  guarantee_id        UUID         REFERENCES guarantee(id),
  check_point         VARCHAR(40)  NOT NULL,
  outcome             VARCHAR(40)  NOT NULL,
  rule_version        VARCHAR(80),
  source_versions     JSONB        NOT NULL DEFAULT '{}'::jsonb,
  checked_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  checked_by          VARCHAR(160),
  correlation_id      VARCHAR(64),
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT ck_eligibility_check_point CHECK (check_point IN
      ('APPLICATION_SUBMISSION','PRE_ISSUANCE','PRE_AMENDMENT','CLAIM_ACTION','AD_HOC')),
  CONSTRAINT ck_eligibility_outcome CHECK (outcome IN
      ('PASS','WARNING','MANUAL_REVIEW','HOLD','REJECT','UNKNOWN_NOT_VERIFIED'))
);
CREATE INDEX ix_eligibility_check_supplier ON eligibility_check(supplier_profile_id);
CREATE INDEX ix_eligibility_check_institution ON eligibility_check(institution_id);

CREATE TABLE procurement_reference (
  id                       UUID PRIMARY KEY,
  institution_id           UUID         NOT NULL,
  procuring_entity_name    VARCHAR(250),
  tender_reference         VARCHAR(120) NOT NULL,
  lot_reference            VARCHAR(120),
  procurement_method       VARCHAR(80),
  financing_regime         VARCHAR(80),
  egp_reference            VARCHAR(160),
  contract_reference       VARCHAR(120),
  sbd_version              VARCHAR(80),
  rule_version             VARCHAR(80),
  authority               VARCHAR(60)  NOT NULL DEFAULT 'EXTERNAL',
  synchronised_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  row_version              BIGINT       NOT NULL DEFAULT 0,
  created_at               TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_by               VARCHAR(120),
  updated_at               TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_by               VARCHAR(120),
  correlation_id           VARCHAR(64)
);
CREATE INDEX ix_procurement_reference_tender ON procurement_reference(institution_id, tender_reference);
CREATE UNIQUE INDEX ux_procurement_reference_egp
  ON procurement_reference(egp_reference) WHERE egp_reference IS NOT NULL;
CREATE TRIGGER trg_procurement_reference_touch BEFORE INSERT ON procurement_reference
  FOR EACH ROW EXECUTE FUNCTION ngep_touch_audit();