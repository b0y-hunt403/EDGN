-- ---------------------------------------------------------------------------
-- V16: the twelve configurable guarantee product categories with an initial
-- published rule version (SRS 4.3, chapter 5).
--
-- The rule payloads below contain STRUCTURAL configuration only: which fields,
-- which evidence, which lifecycle events and which issuer eligibility rules are
-- configurable. They deliberately contain no legal amount, fee, deadline or
-- eligibility threshold, because the SRS states that legal terms, authorised
-- issuers and required fields remain "proposed baselines" until approved by the
-- responsible institution and legal/regulatory stakeholders (SRS 5.x validation
-- status). Institutions publish their own approved versions through
-- POST /api/v1/products/{code}/versions.
-- ---------------------------------------------------------------------------

INSERT INTO guarantee_product (id, code, name, guarantee_type, description, created_by)
VALUES
 (gen_random_uuid(),'BID-GUARANTEE','Bid Guarantee','BID_GUARANTEE',
  'Security covering a bid submission to a tendering authority.','system'),
 (gen_random_uuid(),'PERFORMANCE-GUARANTEE','Performance Guarantee','PERFORMANCE_GUARANTEE',
  'Security covering secured obligations under an awarded contract.','system'),
 (gen_random_uuid(),'ADVANCE-PAYMENT-GUARANTEE','Advance Payment Guarantee','ADVANCE_PAYMENT_GUARANTEE',
  'Security covering an advance payment made against a contract.','system'),
 (gen_random_uuid(),'RETENTION-GUARANTEE','Retention Guarantee','RETENTION_GUARANTEE',
  'Security substituting contractual cash retention.','system'),
 (gen_random_uuid(),'PAYMENT-GUARANTEE','Payment Guarantee','PAYMENT_GUARANTEE',
  'Security covering payment obligations under a purchase or supply contract.','system'),
 (gen_random_uuid(),'SUPPLIERS-CREDIT-GUARANTEE','Suppliers'' Credit Guarantee','SUPPLIERS_CREDIT_GUARANTEE',
  'Credit cover for goods supplied on credit terms.','system'),
 (gen_random_uuid(),'CUSTOMS-DUTY-GUARANTEE','Customs Duty Guarantee','CUSTOMS_DUTY_GUARANTEE',
  'Security covering customs duty exposure on a declaration.','system'),
 (gen_random_uuid(),'CUSTOMS-DISPUTE-GUARANTEE','Customs Dispute Guarantee','CUSTOMS_DISPUTE_GUARANTEE',
  'Security covering a disputed customs assessment.','system'),
 (gen_random_uuid(),'LOAN-CREDIT-GUARANTEE','Loan / Credit Guarantee','LOAN_CREDIT_GUARANTEE',
  'Guarantee of a lender exposure to a borrower.','system'),
 (gen_random_uuid(),'SHIPPING-STEAMERS-GUARANTEE','Shipping / Steamer''s Guarantee','SHIPPING_STEAMERS_GUARANTEE',
  'Delivery undertaking given by a carrier.','system'),
 (gen_random_uuid(),'FOREIGN-BANK-GUARANTEE','Foreign Bank Guarantee','FOREIGN_BANK_GUARANTEE',
  'Cross-border guarantee involving a foreign issuing or advising bank.','system'),
 (gen_random_uuid(),'OTHER-CONTRACT-GUARANTEE','Other Contract Guarantee','OTHER_CONTRACT_GUARANTEE',
  'Any other contract guarantee requiring an approved product dossier before activation.','system');

INSERT INTO guarantee_product_version (
  id, product_id, version_number, status, effective_from, effective_to, rule_payload,
  required_fields, required_evidence, default_currency, legal_source, legal_source_version,
  change_summary, published_by, published_at)
SELECT
  gen_random_uuid(),
  p.id,
  1,
  'PUBLISHED',
  DATE '2026-01-01',
  NULL,
  jsonb_build_object(
    'approvalPath', jsonb_build_array('MAKER','CHECKER','APPROVER'),
    'signingRequired', true,
    'claimPathEnabled', true,
    'counterGuaranteeStructure', jsonb_build_array('DIRECT','INDIRECT','COUNTER_GUARANTEE'),
    'amountLimits', jsonb_build_object('configured', false,
      'note', 'Numerical thresholds must be supplied by the responsible institution and legal owner.'),
    'issuerEligibility', jsonb_build_object('configured', false,
      'note', 'Acceptable issuer list must be supplied and approved per institution and beneficiary.'),
    'validityRule', jsonb_build_object('configured', false,
      'note', 'Validity comparison rules must be configured per procurement/contract context.')),
  CASE p.guarantee_type
    WHEN 'BID_GUARANTEE' THEN '["bidTenderReference","submissionDeadline","bidValidityEnd","bidSecurityAmount","beneficiaryRequirement"]'::jsonb
    WHEN 'PERFORMANCE_GUARANTEE' THEN '["awardContractReference","securedObligations","guaranteeAmount","performancePeriodEnd"]'::jsonb
    WHEN 'ADVANCE_PAYMENT_GUARANTEE' THEN '["advanceAmount","paymentMilestone","recoverySchedule","underlyingContract"]'::jsonb
    WHEN 'RETENTION_GUARANTEE' THEN '["retentionAmount","retentionPercentage","defectsLiabilityPeriodEnd","completionEvidenceReference"]'::jsonb
    WHEN 'PAYMENT_GUARANTEE' THEN '["purchaseContractReference","paymentMilestones","coveredAmount"]'::jsonb
    WHEN 'SUPPLIERS_CREDIT_GUARANTEE' THEN '["creditSaleAgreement","debtor","creditTenorEnd","approvedCreditLimit"]'::jsonb
    WHEN 'CUSTOMS_DUTY_GUARANTEE' THEN '["customsDeclaration","dutyAssessmentReference","securedAmount","customsProcedure"]'::jsonb
    WHEN 'CUSTOMS_DISPUTE_GUARANTEE' THEN '["disputedAssessment","disputeCaseReference","securedAmount","competentAuthority"]'::jsonb
    WHEN 'LOAN_CREDIT-GUARANTEE' THEN '["loanFacility","borrower","coveredExposure","guaranteedPercentage","coverageCeiling"]'::jsonb
    WHEN 'SHIPPING_STEAMERS-GUARANTEE' THEN '["billOfLading","shipmentReference","cargoDescription","deliveryUndertaking"]'::jsonb
    WHEN 'FOREIGN_BANK-GUARANTEE' THEN '["issuingBank","advisingBank","governingLaw","presentationPlace","applicableRuleset"]'::jsonb
    ELSE '["contractTemplateReference","securedObligation","issuerEligibilityClass","permittedClauses"]'::jsonb
  END,
  '[]'::jsonb,
  'ETB',
  'NGELP SRS v6.1 - proposed baseline, not an approved legal instrument',
  'SRS-6.1',
  'Initial structural rule version. Legal terms, amounts, fees and approval thresholds are pending institutional and legal approval.',
  'system',
  now()
FROM guarantee_product p;

INSERT INTO debarment_source (id, code, name, source_type, scope_note, trust_reference)
VALUES
 (gen_random_uuid(),'FPPA-EGP','Ethiopian Federal Public Procurement / e-GP','ETHIOPIAN_PUBLIC_PROCUREMENT',
  'National Ethiopian public procurement debarment and supplier eligibility.','Configure FPPA/e-GP interface trust reference'),
 (gen_random_uuid(),'WORLD-BANK','World Bank debarment and sanctions list','INTERNATIONAL_MDB',
  'World Bank debarment and cross-debarment. Applicable only where a financing or procurement rule requires it.','Configure World Bank list trust reference'),
 (gen_random_uuid(),'AFDB','African Development Bank debarment list','INTERNATIONAL_MDB',
  'AfDB debarment and cross-debarment. Applicable only where a financing or procurement rule requires it.','Configure AfDB list trust reference');