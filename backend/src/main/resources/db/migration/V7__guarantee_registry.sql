-- ---------------------------------------------------------------------------
-- V7: national guarantee registry - structured guarantee record, immutable
-- instrument versions, relationships and status history (SRS 4.6, 7.1, 7.2).
-- ---------------------------------------------------------------------------

CREATE TABLE guarantee (
  id                          UUID PRIMARY KEY,
  reference                   VARCHAR(60)  NOT NULL,
  verification_code           VARCHAR(40)  NOT NULL,
  institution_id              UUID         NOT NULL REFERENCES institution(id),
  application_id              UUID         REFERENCES guarantee_application(id),
  application_reference       VARCHAR(60),
  issuer_guarantee_number     VARCHAR(120),
  applicant_institution_id    UUID         REFERENCES institution(id),
  applicant_name              VARCHAR(250) NOT NULL,
  beneficiary_institution_id  UUID         REFERENCES institution(id),
  beneficiary_name            VARCHAR(250) NOT NULL,
  product_id                  UUID         NOT NULL REFERENCES guarantee_product(id),
  product_code                VARCHAR(60)  NOT NULL,
  product_version_id          UUID         NOT NULL REFERENCES guarantee_product_version(id),
  product_version_label       VARCHAR(20)  NOT NULL,
  guarantee_type              VARCHAR(40)  NOT NULL,
  amount                      NUMERIC(19,4) NOT NULL,
  outstanding_amount          NUMERIC(19,4) NOT NULL,
  claimed_amount              NUMERIC(19,4),
  settled_amount              NUMERIC(19,4),
  currency                    VARCHAR(3)   NOT NULL,
  issue_date                  DATE         NOT NULL,
  effective_date              DATE         NOT NULL,
  expiry_date                 DATE         NOT NULL,
  previous_expiry_date        DATE,
  registry_state              VARCHAR(20)  NOT NULL DEFAULT 'SUBMITTED',
  status                      VARCHAR(30)  NOT NULL DEFAULT 'ISSUED',
  contract_reference          VARCHAR(120),
  contract_title              VARCHAR(300),
  tender_reference            VARCHAR(120),
  procurement_reference       VARCHAR(120),
  purpose                     VARCHAR(1000),
  branch_code                 VARCHAR(60),
  issuer_confirmed_at         TIMESTAMPTZ,
  issuer_confirmed_by         VARCHAR(160),
  issuer_confirmation_reference VARCHAR(160),
  signed_document_id          UUID,
  signed_document_checksum    VARCHAR(64),
  signature_status            VARCHAR(30)  NOT NULL DEFAULT 'UNVERIFIED',
  signature_verified_at       TIMESTAMPTZ,
  public_amount_visible       BOOLEAN      NOT NULL DEFAULT TRUE,
  released_at                 TIMESTAMPTZ,
  release_reference           VARCHAR(160),
  discharged_at               TIMESTAMPTZ,
  discharge_reference         VARCHAR(160),
  closed_at                   TIMESTAMPTZ,
  quarantine_reason           VARCHAR(500),
  current_version             INTEGER      NOT NULL DEFAULT 1,
  row_version                 BIGINT       NOT NULL DEFAULT 0,
  created_at                  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_by                  VARCHAR(120),
  updated_at                  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_by                  VARCHAR(120),
  correlation_id              VARCHAR(64),
  CONSTRAINT ux_guarantee_reference UNIQUE (reference),
  CONSTRAINT ux_guarantee_verification_code UNIQUE (verification_code),
  CONSTRAINT ck_guarantee_amount CHECK (amount > 0),
  CONSTRAINT ck_guarantee_outstanding CHECK (outstanding_amount >= 0),
  CONSTRAINT ck_guarantee_currency CHECK (currency ~ '^[A-Z]{3}$'),
  CONSTRAINT ck_guarantee_dates CHECK (expiry_date > effective_date),
  CONSTRAINT ck_guarantee_status CHECK (status IN (
      'ISSUED','ACTIVE','AMENDED','EXTENDED','UNDER_CLAIM','CLAIMED','PARTIALLY_SETTLED',
      'RELEASE_REQUESTED','RELEASED','EXPIRED','DISCHARGED','CANCELLED','QUARANTINED','CLOSED')),
  CONSTRAINT ck_guarantee_registry_state CHECK (registry_state IN (
      'SUBMITTED','ISSUER_CONFIRMED','REGISTERED','DISPUTED','SUPERSEDED'))
);
CREATE INDEX ix_guarantee_issuer_status ON guarantee(institution_id, status);
CREATE INDEX ix_guarantee_applicant ON guarantee(applicant_institution_id);
CREATE INDEX ix_guarantee_beneficiary ON guarantee(beneficiary_institution_id);
CREATE INDEX ix_guarantee_expiry ON guarantee(expiry_date);
CREATE INDEX ix_guarantee_type ON guarantee(guarantee_type);
CREATE INDEX ix_guarantee_application ON guarantee(application_id);

-- Issuer reference uniqueness inside the issuing institution (SRS 4.6).
CREATE UNIQUE INDEX ux_guarantee_issuer_reference
  ON guarantee(institution_id, issuer_guarantee_number)
  WHERE issuer_guarantee_number IS NOT NULL;

CREATE TRIGGER trg_guarantee_touch BEFORE INSERT ON guarantee
  FOR EACH ROW EXECUTE FUNCTION ngep_touch_audit();

CREATE TABLE guarantee_version (
  id                             UUID PRIMARY KEY,
  guarantee_id                   UUID         NOT NULL REFERENCES guarantee(id),
  institution_id                 UUID         NOT NULL REFERENCES institution(id),
  version_number                 INTEGER      NOT NULL,
  kind                           VARCHAR(20)  NOT NULL DEFAULT 'ORIGINAL',
  effective_from                 DATE         NOT NULL,
  effective_to                   DATE,
  amount                         NUMERIC(19,4),
  currency                       VARCHAR(3),
  expiry_date                    DATE,
  reason                         VARCHAR(1000),
  signed_by                      VARCHAR(200),
  signed_by_role                 VARCHAR(80),
  signed_at                      TIMESTAMPTZ,
  document_id                    UUID,
  document_checksum              VARCHAR(64),
  signature_validation_result    VARCHAR(40),
  signature_validated_at         TIMESTAMPTZ,
  is_current                     BOOLEAN      NOT NULL DEFAULT TRUE,
  supersedes_version_number      INTEGER,
  issuer_confirmation_reference  VARCHAR(160),
  created_at                     TIMESTAMPTZ  NOT NULL DEFAULT now(),
  correlation_id                 VARCHAR(64),
  CONSTRAINT ux_guarantee_version UNIQUE (guarantee_id, version_number),
  CONSTRAINT ck_guarantee_version_kind CHECK (kind IN
      ('ORIGINAL','AMENDMENT','EXTENSION','COUNTER_GUARANTEE','REPLACEMENT'))
);
CREATE INDEX ix_guarantee_version_guarantee ON guarantee_version(guarantee_id);
CREATE INDEX ix_guarantee_version_current ON guarantee_version(guarantee_id, is_current);

-- Signed instrument versions are append-only: no update, no delete.
CREATE OR REPLACE FUNCTION ngep_reject_immutable_change() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only; % is not permitted', TG_TABLE_NAME, TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_guarantee_version_immutable BEFORE UPDATE OR DELETE ON guarantee_version
  FOR EACH ROW EXECUTE FUNCTION ngep_reject_immutable_change();

CREATE TABLE guarantee_relationship (
  id                    UUID PRIMARY KEY,
  guarantee_id          UUID         NOT NULL REFERENCES guarantee(id),
  related_guarantee_id  UUID         NOT NULL REFERENCES guarantee(id),
  institution_id        UUID         NOT NULL REFERENCES institution(id),
  relationship_type     VARCHAR(30)  NOT NULL,
  independent_instrument BOOLEAN     NOT NULL DEFAULT TRUE,
  established_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
  notes                 VARCHAR(500),
  row_version           BIGINT       NOT NULL DEFAULT 0,
  created_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_by            VARCHAR(120),
  updated_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_by            VARCHAR(120),
  correlation_id        VARCHAR(64),
  CONSTRAINT ux_guarantee_relationship UNIQUE (guarantee_id, related_guarantee_id, relationship_type),
  CONSTRAINT ck_guarantee_relationship_type CHECK (relationship_type IN
      ('COUNTER_GUARANTEE','PRIMARY','ADVISED')),
  CONSTRAINT ck_guarantee_relationship_distinct CHECK (guarantee_id <> related_guarantee_id)
);
CREATE INDEX ix_guarantee_relationship_guarantee ON guarantee_relationship(guarantee_id);
CREATE INDEX ix_guarantee_relationship_related ON guarantee_relationship(related_guarantee_id);
CREATE TRIGGER trg_guarantee_relationship_touch BEFORE INSERT ON guarantee_relationship
  FOR EACH ROW EXECUTE FUNCTION ngep_touch_audit();

CREATE TABLE guarantee_status_history (
  id                   UUID PRIMARY KEY,
  guarantee_id         UUID         NOT NULL REFERENCES guarantee(id),
  institution_id       UUID         NOT NULL REFERENCES institution(id),
  guarantee_reference  VARCHAR(60),
  from_status          VARCHAR(30),
  to_status            VARCHAR(30)  NOT NULL,
  source               VARCHAR(40)  NOT NULL,
  actor_id             VARCHAR(160),
  reason               VARCHAR(1000),
  occurred_at          TIMESTAMPTZ  NOT NULL,
  rule_version         VARCHAR(80),
  created_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
  correlation_id       VARCHAR(64)
);
CREATE INDEX ix_gsh_guarantee ON guarantee_status_history(guarantee_id, occurred_at);
CREATE INDEX ix_gsh_institution ON guarantee_status_history(institution_id);
CREATE TRIGGER trg_gsh_immutable BEFORE UPDATE OR DELETE ON guarantee_status_history
  FOR EACH ROW EXECUTE FUNCTION ngep_reject_immutable_change();