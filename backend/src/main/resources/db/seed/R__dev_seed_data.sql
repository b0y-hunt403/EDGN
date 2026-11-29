-- ---------------------------------------------------------------------------
-- Development seed data. Loaded only by the `dev` profile
-- (spring.flyway.locations includes db/seed). NEVER loaded in staging or
-- production. Contains synthetic institutions and identities for local use only.
-- ---------------------------------------------------------------------------

INSERT INTO institution (id, code, legal_name, trading_name, institution_type, status, registration_number,
    licence_reference, country_code, region, city, contact_email, contact_phone, data_sharing_scope,
    integration_status, created_by)
VALUES
 ('11111111-0000-0000-0000-000000000001','NLT-OPS','NEXT-LEVEL TECHNOLOGIES PLC','NGELP Platform Operator',
  'PLATFORM_OPERATOR','ACTIVE','NLT-REG-001',NULL,'ETH','Addis Ababa','Addis Ababa',
  'operations@ngelp.local','+251115000001','Platform operations. No issuer decision authority.','SANDBOX','seed'),
 ('11111111-0000-0000-0000-000000000002','DEMA-ISSUER-1','Development Bank of Example','Demo Bank',
  'ISSUER','ACTIVE','DBE-REG-001','LIC-2027-001','ETH','Addis Ababa','Addis Ababa',
  'guarantees@dbexample.test','+251115000002','Synthetic demonstration data only.','SANDBOX','seed'),
 ('11111111-0000-0000-0000-000000000003','DEMO-APPLICANT','Example Construction Works PLC','ECW',
  'APPLICANT_ORGANIZATION','ACTIVE','ECW-REG-001',NULL,'ETH','Addis Ababa','Addis Ababa',
  'guarantees@ecwexample.test','+251115000003','Synthetic demonstration data only.','SANDBOX','seed'),
 ('11111111-0000-0000-0000-000000000004','DEMO-BENEFICIARY','Example Regional Procurement Authority','ERPA',
  'BENEFICIARY','ACTIVE','ERPA-REG-001',NULL,'ETH','Oromia','Addis Ababa',
  'guarantees@erpaexample.test','+251115000004','Synthetic demonstration data only.','SANDBOX','seed');

-- Every product is activated for the demonstration issuer so the local end-to-end
-- journey works out of the box.
INSERT INTO institution_product_activation (id, institution_id, product_id, product_version_id, eligible, active,
    approved_by, approved_at, evidence_reference, decision_reason)
SELECT gen_random_uuid(), '11111111-0000-0000-0000-000000000002', p.id, v.id, TRUE, TRUE,
    'seed', now(), 'SEED-EVIDENCE', 'Local development activation (synthetic)'
FROM guarantee_product p
JOIN LATERAL (
    SELECT id FROM guarantee_product_version vp
    WHERE vp.product_id = p.id AND vp.status = 'PUBLISHED'
    ORDER BY vp.version_number DESC LIMIT 1
) v ON TRUE;

INSERT INTO platform_user (id, identity_subject, email, full_name, job_title, status, identity_provider, created_by)
VALUES
 ('22222222-0000-0000-0000-000000000001','dev.operator','operator@ngelp.local','Platform Operator',
  'NGELP Operations','ACTIVE','ngelp-dev','seed'),
 ('22222222-0000-0000-0000-000000000002','dev.issuer.maker','maker@dbexample.test','Dev Issuer Maker',
  'Guarantee Officer','ACTIVE','ngelp-dev','seed'),
 ('22222222-0000-0000-0000-000000000003','dev.issuer.checker','checker@dbexample.test','Dev Issuer Checker',
  'Senior Officer','ACTIVE','ngelp-dev','seed'),
 ('22222222-0000-0000-0000-000000000004','dev.issuer.approver','approver@dbexample.test','Dev Issuer Approver',
  'Head of Guarantees','ACTIVE','ngelp-dev','seed'),
 ('22222222-0000-0000-0000-000000000005','dev.issuer.signatory','signatory@dbexample.test','Dev Issuer Signatory',
  'Authorized Signatory','ACTIVE','ngelp-dev','seed'),
 ('22222222-0000-0000-0000-000000000006','dev.applicant','applicant@ecwexample.test','Dev Applicant',
  'Finance Manager','ACTIVE','ngelp-dev','seed'),
 ('22222222-0000-0000-0000-000000000007','dev.beneficiary','beneficiary@erpaexample.test','Dev Beneficiary',
  'Procurement Officer','ACTIVE','ngelp-dev','seed');

INSERT INTO user_role_assignment (id, user_id, institution_id, role_code, status, granted_by, granted_reason)
VALUES
 (gen_random_uuid(),'22222222-0000-0000-0000-000000000001',NULL,'PLATFORM_OPERATOR','ACTIVE','seed','Local development operator'),
 (gen_random_uuid(),'22222222-0000-0000-0000-000000000002','11111111-0000-0000-0000-000000000002','ISSUER_MAKER','ACTIVE','seed','Local development'),
 (gen_random_uuid(),'22222222-0000-0000-0000-000000000003','11111111-0000-0000-0000-000000000002','ISSUER_CHECKER','ACTIVE','seed','Local development'),
 (gen_random_uuid(),'22222222-0000-0000-0000-000000000004','11111111-0000-0000-0000-000000000002','ISSUER_APPROVER','ACTIVE','seed','Local development'),
 (gen_random_uuid(),'22222222-0000-0000-0000-000000000005','11111111-0000-0000-0000-000000000002','ISSUER_SIGNATORY','ACTIVE','seed','Local development'),
 (gen_random_uuid(),'22222222-0000-0000-0000-000000000006','11111111-0000-0000-0000-000000000003','APPLICANT','ACTIVE','seed','Local development'),
 (gen_random_uuid(),'22222222-0000-0000-0000-000000000007','11111111-0000-0000-0000-000000000004','BENEFICIARY_OFFICER','ACTIVE','seed','Local development');