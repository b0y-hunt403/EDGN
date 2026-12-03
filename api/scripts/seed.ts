import "dotenv/config";
import { createHash } from "node:crypto";
import { Pool } from "pg";
import { hashPassword } from "../src/auth/password.util";
import { ROLE_DEFINITIONS } from "../src/common/permissions";
import { buildPgSslOption, normalizePgConnectionString } from "../src/database";
import { runMigrations } from "./migrate";

if (process.env.NODE_ENV === "production" && !process.env.DEMO_SEED_PASSWORD) {
  console.error("Refusing to seed demo accounts in production without DEMO_SEED_PASSWORD.");
  process.exit(1);
}

const DEMO_PASSWORD = process.env.DEMO_SEED_PASSWORD || "Demo#2026";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL is required in api/.env");
  process.exit(1);
}

const pool = new Pool({
  connectionString: normalizePgConnectionString(connectionString),
  ssl: buildPgSslOption(connectionString),
  connectionTimeoutMillis: 30_000,
});

const SRS_PRODUCTS = [
  { code: "BID_GUARANTEE", name: "Bid Guarantee", category: "Procurement", arrangement: "DIRECT", docs: ["Invitation to Bid", "Trade License", "Application Form"] },
  { code: "PERFORMANCE_GUARANTEE", name: "Performance Guarantee", category: "Procurement", arrangement: "DIRECT", docs: ["Signed Contract", "Letter of Award", "Board Resolution"] },
  { code: "ADVANCE_PAYMENT_GUARANTEE", name: "Advance Payment Guarantee", category: "Procurement", arrangement: "DIRECT", docs: ["Contract Agreement", "Advance Invoice", "Repayment Schedule"] },
  { code: "RETENTION_GUARANTEE", name: "Retention Guarantee", category: "Construction", arrangement: "DIRECT", docs: ["Completion Certificate", "Contract Agreement"] },
  { code: "PAYMENT_GUARANTEE", name: "Payment Guarantee", category: "Commercial", arrangement: "DIRECT", docs: ["Supply Contract", "Proforma Invoice"] },
  { code: "SUPPLIERS_CREDIT_GUARANTEE", name: "Suppliers' Credit Guarantee", category: "Trade Finance", arrangement: "DIRECT", docs: ["Credit Agreement", "Commercial Invoice"] },
  { code: "CUSTOMS_DUTY_GUARANTEE", name: "Customs Duty Guarantee", category: "Customs", arrangement: "DIRECT", docs: ["Customs Declaration", "Bill of Lading"] },
  { code: "CUSTOMS_DISPUTE_GUARANTEE", name: "Customs Dispute Guarantee", category: "Customs", arrangement: "DIRECT", docs: ["Customs Assessment Notice", "Appeal Filing"] },
  { code: "LOAN_CREDIT_GUARANTEE", name: "Loan / Credit Guarantee", category: "Credit", arrangement: "INDIRECT", docs: ["Loan Facility Agreement", "Credit Appraisal"] },
  { code: "SHIPPING_STEAMER_GUARANTEE", name: "Shipping / Steamer's Guarantee", category: "Maritime", arrangement: "DIRECT", docs: ["Airway/Seaway Bill", "Indemnity Letter"] },
  { code: "FOREIGN_BANK_GUARANTEE", name: "Foreign Bank Guarantee", category: "Cross-Border", arrangement: "COUNTER", docs: ["Counter-Guarantee Swift MT760", "Underlying Contract"] },
  { code: "OTHER_CONTRACT_GUARANTEE", name: "Other Contract Guarantee", category: "General", arrangement: "DIRECT", docs: ["Contract Document", "Supporting Authorization"] },
];

const INSTITUTIONS = [
  {
    code: "NLT-OPS",
    legalName: "NGELP Platform Operations (NEXT-LEVEL TECHNOLOGIES PLC)",
    tradingName: "NGELP Platform Operations",
    type: "PLATFORM_OPERATOR",
    registrationNumber: "NLT-REG-001",
    tin: "0010001001",
    contactEmail: "operations@ngelp.local",
    contactPhone: "+251115000001",
    region: "Addis Ababa",
    city: "Addis Ababa",
  },
  {
    code: "DEMO-BANK",
    legalName: "Demo Commercial Bank",
    tradingName: "Demo Commercial Bank",
    type: "ISSUER",
    registrationNumber: "DCB-LIC-2026-01",
    tin: "0020002002",
    contactEmail: "guarantees@demobank.et",
    contactPhone: "+251115000002",
    region: "Addis Ababa",
    city: "Addis Ababa",
  },
  {
    code: "CBE",
    legalName: "Commercial Bank of Ethiopia",
    tradingName: "CBE",
    type: "ISSUER",
    registrationNumber: "NBE-CBE-LIC-001",
    tin: "0000012345",
    contactEmail: "guarantees@cbe.com.et",
    contactPhone: "+251115515004",
    region: "Addis Ababa",
    city: "Addis Ababa",
  },
  {
    code: "ABC-CONST",
    legalName: "ABC Construction PLC",
    tradingName: "ABC Construction",
    type: "APPLICANT_ORGANIZATION",
    registrationNumber: "ABC-REG-2026-01",
    tin: "0030003003",
    contactEmail: "guarantees@abcconstruction.et",
    contactPhone: "+251115000003",
    region: "Addis Ababa",
    city: "Addis Ababa",
  },
  {
    code: "DEMO-PROC",
    legalName: "Demo Procurement Authority",
    tradingName: "Demo Procurement Authority",
    type: "BENEFICIARY",
    registrationNumber: "DPA-GOV-2026-01",
    tin: "0040004004",
    contactEmail: "tenders@demoprocurement.et",
    contactPhone: "+251115000004",
    region: "Addis Ababa",
    city: "Addis Ababa",
  },
  {
    code: "DEMO-REGULATOR",
    legalName: "Authorized Oversight Institution",
    tradingName: "Oversight Authority",
    type: "REGULATOR",
    registrationNumber: "AOI-REG-2026-01",
    tin: "0050005005",
    contactEmail: "oversight@regulator.et",
    contactPhone: "+251115000005",
    region: "Addis Ababa",
    city: "Addis Ababa",
  },
  {
    code: "FED-COURT",
    legalName: "Federal First Instance Court — Commercial Bench",
    tradingName: "Federal First Instance Court",
    type: "COURT",
    registrationNumber: "FIFC-COURT-2026-01",
    tin: "0060006006",
    contactEmail: "registry@fedcourt.example.et",
    contactPhone: "+251115000006",
    region: "Addis Ababa",
    city: "Addis Ababa",
  },
];

const USERS = [
  {
    email: "operator@ngelp.local",
    phone: "+251911000001",
    fullName: "Platform Operator",
    jobTitle: "NGELP Operations Director",
    roleCode: "PLATFORM_OPERATOR",
    institutionCode: "NLT-OPS",
  },
  {
    email: "support@ngelp.local",
    phone: "+251911000030",
    fullName: "Platform Support Officer",
    jobTitle: "Institution Support Lead",
    roleCode: "SUPPORT",
    institutionCode: "NLT-OPS",
  },
  {
    email: "finance@ngelp.local",
    phone: "+251911000031",
    fullName: "System Finance Manager",
    jobTitle: "Platform Finance Manager",
    roleCode: "SYSTEM_FINANCE_MANAGER",
    institutionCode: "NLT-OPS",
  },
  {
    email: "bankadmin@demobank.et",
    phone: "+251911000009",
    fullName: "Demo Bank Administrator",
    jobTitle: "Institution Administrator",
    roleCode: "INSTITUTION_ADMIN",
    institutionCode: "DEMO-BANK",
  },
  {
    email: "maker@demobank.et",
    phone: "+251911000002",
    fullName: "Issuer Maker Officer",
    jobTitle: "Guarantee Underwriting Maker",
    roleCode: "ISSUER_MAKER",
    institutionCode: "DEMO-BANK",
  },
  {
    email: "checker@demobank.et",
    phone: "+251911000003",
    fullName: "Issuer Checker Officer",
    jobTitle: "Senior Credit Checker",
    roleCode: "ISSUER_CHECKER",
    institutionCode: "DEMO-BANK",
  },
  {
    email: "approver@demobank.et",
    phone: "+251911000004",
    fullName: "Issuer Approver Officer",
    jobTitle: "Head of Guarantees & Signatory",
    roleCode: "ISSUER_APPROVER",
    institutionCode: "DEMO-BANK",
  },
  {
    email: "bankadmin@cbe.et",
    phone: "+251911000019",
    fullName: "CBE Institution Administrator",
    jobTitle: "Trade Finance Systems Admin",
    roleCode: "INSTITUTION_ADMIN",
    institutionCode: "CBE",
  },
  {
    email: "maker@cbe.et",
    phone: "+251911000012",
    fullName: "CBE Guarantee Maker",
    jobTitle: "Trade Finance Maker Officer",
    roleCode: "ISSUER_MAKER",
    institutionCode: "CBE",
  },
  {
    email: "checker@cbe.et",
    phone: "+251911000013",
    fullName: "CBE Guarantee Checker",
    jobTitle: "Trade Finance Checker Officer",
    roleCode: "ISSUER_CHECKER",
    institutionCode: "CBE",
  },
  {
    email: "approver@cbe.et",
    phone: "+251911000014",
    fullName: "CBE Guarantee Approver",
    jobTitle: "Director of Guarantee Issuance",
    roleCode: "ISSUER_APPROVER",
    institutionCode: "CBE",
  },
  {
    email: "applicant@abcconstruction.et",
    phone: "+251911000006",
    fullName: "ABC Finance Director",
    jobTitle: "Finance & Treasury Manager",
    roleCode: "APPLICANT",
    institutionCode: "ABC-CONST",
  },
  {
    email: "beneficiary@demoprocurement.et",
    phone: "+251911000007",
    fullName: "Procurement Guarantee Officer",
    jobTitle: "Procurement Verification Lead",
    roleCode: "BENEFICIARY_OFFICER",
    institutionCode: "DEMO-PROC",
  },
  {
    email: "regulator@regulator.et",
    phone: "+251911000008",
    fullName: "Oversight Mandate Officer",
    jobTitle: "Supervisory Oversight Analyst",
    roleCode: "REGULATOR",
    institutionCode: "DEMO-REGULATOR",
  },
  {
    email: "courtadmin@fedcourt.example.et",
    phone: "+251911000021",
    fullName: "Federal Court Administrator",
    jobTitle: "Court Administrator",
    roleCode: "COURT_ADMIN",
    institutionCode: "FED-COURT",
  },
  {
    email: "judge@fedcourt.example.et",
    phone: "+251911000022",
    fullName: "Commercial Bench Judge",
    jobTitle: "Presiding Judge",
    roleCode: "JUDGE",
    institutionCode: "FED-COURT",
  },
  {
    email: "clerk@fedcourt.example.et",
    phone: "+251911000023",
    fullName: "Court Registry Clerk",
    jobTitle: "Court Clerk",
    roleCode: "COURT_CLERK",
    institutionCode: "FED-COURT",
  },
];

async function main(): Promise<void> {
  await runMigrations(pool);
  console.log("Migrations verified.");

  const roleIdByCode = new Map<string, string>();
  const permIdByCode = new Map<string, string>();

  for (const [roleCode, def] of Object.entries(ROLE_DEFINITIONS)) {
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO role (code, name, description, scope_type, is_privileged)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (code) DO UPDATE SET
         name = EXCLUDED.name,
         description = EXCLUDED.description,
         scope_type = EXCLUDED.scope_type,
         is_privileged = EXCLUDED.is_privileged
       RETURNING id`,
      [roleCode, def.name, def.description, def.scopeType, def.isPrivileged],
    );
    const roleId = rows[0].id;
    roleIdByCode.set(roleCode, roleId);

    for (const permCode of def.permissions) {
      let permId = permIdByCode.get(permCode);
      if (!permId) {
        const [mod, act] = permCode.split(":");
        const pRes = await pool.query<{ id: string }>(
          `INSERT INTO permission (code, module, action, description)
           VALUES ($1,$2,$3,$4)
           ON CONFLICT (code) DO UPDATE SET module = EXCLUDED.module
           RETURNING id`,
          [permCode, mod || "core", act || "access", permCode],
        );
        permId = pRes.rows[0].id;
        permIdByCode.set(permCode, permId);
      }
      await pool.query(
        `INSERT INTO role_permission (role_id, permission_id)
         VALUES ($1,$2) ON CONFLICT DO NOTHING`,
        [roleId, permId],
      );
    }
  }
  console.log(`Seeded ${roleIdByCode.size} roles and ${permIdByCode.size} permissions.`);

  const productIds = new Map<string, string>();
  for (const p of SRS_PRODUCTS) {
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO guarantee_product
         (code, name, category, description, arrangement_type, default_currency, required_documents, status)
       VALUES ($1,$2,$3,$4,$5,'ETB',$6,'ACTIVE')
       ON CONFLICT (code) DO UPDATE SET
         name = EXCLUDED.name,
         category = EXCLUDED.category,
         required_documents = EXCLUDED.required_documents
       RETURNING id`,
      [p.code, p.name, p.category, `${p.name} regulated workflow template`, p.arrangement, p.docs],
    );
    productIds.set(p.code, rows[0].id);

    await pool.query(
      `INSERT INTO product_rule_version
         (product_id, version_no, legal_source, effective_from, min_amount, max_validity_days, rule_payload, status)
       VALUES ($1, 1, 'NGELP SRS v6.1 Baseline', '2026-01-01', 1000, 1825, $2::jsonb, 'PUBLISHED')
       ON CONFLICT (product_id, version_no) DO NOTHING`,
      [rows[0].id, JSON.stringify({ requiredDocuments: p.docs, multiCurrencyReady: true })],
    );
  }
  console.log(`Seeded ${SRS_PRODUCTS.length} guarantee products.`);

  const institutionIds = new Map<string, string>();
  const tenantIds = new Map<string, string>();

  for (const inst of INSTITUTIONS) {
    const tenantRes = await pool.query<{ id: string }>(
      `INSERT INTO tenant (code, name, status)
       VALUES ($1, $2, 'ACTIVE')
       ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, updated_at = now()
       RETURNING id`,
      [inst.code, inst.legalName],
    );
    const tenantId = tenantRes.rows[0].id;
    tenantIds.set(inst.code, tenantId);

    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO institution
         (tenant_id, code, legal_name, trading_name, institution_type, status, registration_number,
          tin, contact_email, contact_phone, region, city)
       VALUES ($1,$2,$3,$4,$5,'ACTIVE',$6,$7,$8,$9,$10,$11)
       ON CONFLICT (code) DO UPDATE SET
         tenant_id = EXCLUDED.tenant_id,
         legal_name = EXCLUDED.legal_name,
         trading_name = EXCLUDED.trading_name,
         institution_type = EXCLUDED.institution_type,
         status = 'ACTIVE',
         tin = EXCLUDED.tin,
         contact_email = EXCLUDED.contact_email,
         contact_phone = EXCLUDED.contact_phone,
         updated_at = now()
       RETURNING id`,
      [
        tenantId,
        inst.code,
        inst.legalName,
        inst.tradingName,
        inst.type,
        inst.registrationNumber,
        inst.tin,
        inst.contactEmail,
        inst.contactPhone,
        inst.region,
        inst.city,
      ],
    );
    institutionIds.set(inst.code, rows[0].id);

    await pool.query(
      `INSERT INTO institution_onboarding (institution_id, stage, checklist_json)
       SELECT $1, 'ACTIVATED', '{"registrationSubmitted":true,"documentsVerified":true,"operatorApproved":true}'::jsonb
       WHERE NOT EXISTS (SELECT 1 FROM institution_onboarding WHERE institution_id = $1)`,
      [rows[0].id],
    );
  }

  const courtId = institutionIds.get("FED-COURT")!;
  await pool.query(
    `INSERT INTO court_profile
       (institution_id, court_code, court_level, jurisdiction, integration_mode,
        contact_email, contact_phone, status)
     VALUES ($1, 'FIFC-COMM-01', 'FEDERAL_FIRST_INSTANCE', 'Federal — Commercial Bench',
             'MANUAL', 'registry@fedcourt.example.et', '+251115000006', 'ACTIVE')
     ON CONFLICT (institution_id) DO UPDATE SET
       court_level = EXCLUDED.court_level,
       jurisdiction = EXCLUDED.jurisdiction,
       integration_mode = EXCLUDED.integration_mode,
       status = 'ACTIVE',
       updated_at = now()`,
    [courtId],
  );

  const demoBankId = institutionIds.get("DEMO-BANK")!;
  const cbeId = institutionIds.get("CBE")!;
  for (const issuerId of [demoBankId, cbeId]) {
    for (const pId of productIds.values()) {
      await pool.query(
        `INSERT INTO institution_product_activation (institution_id, product_id, eligible, active, reason)
         VALUES ($1, $2, TRUE, TRUE, 'Initial SRS v6.1 issuer product eligibility')
         ON CONFLICT (institution_id, product_id) DO UPDATE SET eligible = TRUE, active = TRUE`,
        [issuerId, pId],
      );
    }
  }

  await pool.query(
    `INSERT INTO institution_branch (institution_id, code, name, city, region, status)
     VALUES
       ($1, 'HQ-01', 'Head Office Guarantee Desk', 'Addis Ababa', 'Addis Ababa', 'ACTIVE'),
       ($1, 'BOLE-02', 'Bole Corporate Branch', 'Addis Ababa', 'Addis Ababa', 'ACTIVE'),
       ($2, 'CBE-HQ', 'CBE Trade Finance Head Office', 'Addis Ababa', 'Addis Ababa', 'ACTIVE')
     ON CONFLICT (institution_id, code) DO NOTHING`,
    [demoBankId, cbeId],
  );

  await pool.query(
    `INSERT INTO approval_matrix (institution_id, name, guarantee_type, min_amount, max_amount, required_stages, require_mfa, sla_hours)
     SELECT $1, 'Standard Corporate Matrix', 'ALL', 0, 50000000, 'MAKER,CHECKER,APPROVER,SIGNATORY', TRUE, 24
     WHERE NOT EXISTS (SELECT 1 FROM approval_matrix WHERE institution_id = $1)`,
    [demoBankId],
  );

  await pool.query(
    `INSERT INTO sla_rule (institution_id, process_type, stage, target_hours, warning_hours, escalation_role)
     SELECT $1, 'GUARANTEE_APPLICATION', 'MAKER_REVIEW', 8, 2, 'INSTITUTION_ADMIN'
     WHERE NOT EXISTS (SELECT 1 FROM sla_rule WHERE institution_id = $1)`,
    [demoBankId],
  );

  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const userIds = new Map<string, string>();
  for (const user of USERS) {
    const instId = institutionIds.get(user.institutionCode)!;
    const tenantId = tenantIds.get(user.institutionCode)!;
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO platform_user
         (email, phone, password_hash, full_name, job_title, status, role_code, institution_id, email_verified)
       VALUES ($1,$2,$3,$4,$5,'ACTIVE',$6,$7,TRUE)
       ON CONFLICT (email) DO UPDATE SET
         phone = EXCLUDED.phone,
         password_hash = EXCLUDED.password_hash,
         full_name = EXCLUDED.full_name,
         job_title = EXCLUDED.job_title,
         status = 'ACTIVE',
         role_code = EXCLUDED.role_code,
         institution_id = EXCLUDED.institution_id,
         email_verified = TRUE,
         failed_login_count = 0,
         locked_until = NULL,
         updated_at = now()
       RETURNING id`,
      [
        user.email,
        user.phone,
        passwordHash,
        user.fullName,
        user.jobTitle,
        user.roleCode,
        instId,
      ],
    );
    const userId = rows[0].id;
    userIds.set(user.email, userId);

    const roleId = roleIdByCode.get(user.roleCode);
    if (roleId) {
      await pool.query(
        `INSERT INTO institutional_membership
           (user_id, institution_id, tenant_id, role_id, status, is_primary)
         VALUES ($1,$2,$3,$4,'ACTIVE',TRUE)
         ON CONFLICT (user_id, institution_id, role_id) DO UPDATE SET status = 'ACTIVE'`,
        [userId, instId, tenantId, roleId],
      );
    }
  }
  console.log(`Seeded ${USERS.length} controlled demo accounts (Argon2id).`);

  const applicantId = institutionIds.get("ABC-CONST")!;
  const beneficiaryId = institutionIds.get("DEMO-PROC")!;
  const applicantUserId = userIds.get("applicant@abcconstruction.et")!;
  const makerUserId = userIds.get("maker@demobank.et")!;
  const checkerUserId = userIds.get("checker@demobank.et")!;
  const approverUserId = userIds.get("approver@demobank.et")!;
  const beneficiaryUserId = userIds.get("beneficiary@demoprocurement.et")!;

  const apps = [
    {
      reference: "APP-2026-DEMO1",
      productCode: "PERFORMANCE_GUARANTEE",
      type: "Performance Guarantee",
      amount: 8_750_000,
      contractReference: "DPA/INFRA/2026/017",
      contractTitle: "Addis Ring Road Corridor Package 17",
      tenderValue: 87_500_000,
      effectiveDate: "2026-09-10",
      expiryDate: "2027-09-09",
      status: "DELIVERED_TO_BENEFICIARY",
      issuerDecisionStatus: "APPROVED",
      issuanceConfirmationStatus: "CONFIRMED",
      registryStatus: "REGISTERED",
      deliveryStatus: "DELIVERED",
    },
    {
      reference: "APP-2026-DEMO2",
      productCode: "BID_GUARANTEE",
      type: "Bid Guarantee",
      amount: 1_500_000,
      contractReference: "DPA/NCB/2026/041",
      contractTitle: "Regional Medical Warehouse Construction",
      tenderValue: 30_000_000,
      effectiveDate: "2026-11-01",
      expiryDate: "2027-04-30",
      status: "PENDING_MAKER",
      issuerDecisionStatus: "PENDING",
      issuanceConfirmationStatus: "NOT_STARTED",
      registryStatus: "NOT_REGISTERED",
      deliveryStatus: "NOT_DELIVERED",
    },
    {
      reference: "APP-2026-DEMO3",
      productCode: "ADVANCE_PAYMENT_GUARANTEE",
      type: "Advance Payment Guarantee",
      amount: 4_200_000,
      contractReference: "DPA/APG/2026/018",
      contractTitle: "Water Treatment Expansion Phase II",
      tenderValue: 42_000_000,
      effectiveDate: "2026-10-15",
      expiryDate: "2027-10-14",
      status: "PENDING_ISSUANCE_CONFIRMATION",
      issuerDecisionStatus: "APPROVED",
      issuanceConfirmationStatus: "PENDING_CONFIRMATION",
      registryStatus: "NOT_REGISTERED",
      deliveryStatus: "NOT_DELIVERED",
    },
  ];

  const appIds = new Map<string, string>();
  for (const a of apps) {
    const prodId = productIds.get(a.productCode) ?? null;
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO guarantee_application
         (reference, product_id, product_code, applicant_name, applicant_institution_id,
          beneficiary_name, beneficiary_institution_id, issuer_name, issuer_institution_id,
          guarantee_type, amount, currency, contract_reference, contract_title, tender_value,
          effective_date, expiry_date, branch, status, issuer_decision_status,
          issuance_confirmation_status, registry_status, delivery_status,
          maker_user_id, checker_user_id, approver_user_id, submitted_by, routed_at, acknowledged_by_issuer_at)
       VALUES ($1,$2,$3,'ABC Construction PLC',$4,'Demo Procurement Authority',$5,'Demo Commercial Bank',$6,
               $7,$8,'ETB',$9,$10,$11,$12,$13,'Head Office Guarantee Desk',$14,$15,$16,$17,$18,$19,$20,$21,$22,now(),now())
       ON CONFLICT (reference) DO UPDATE SET
         beneficiary_institution_id = EXCLUDED.beneficiary_institution_id,
         status = EXCLUDED.status,
         issuer_decision_status = EXCLUDED.issuer_decision_status,
         issuance_confirmation_status = EXCLUDED.issuance_confirmation_status,
         registry_status = EXCLUDED.registry_status,
         delivery_status = EXCLUDED.delivery_status,
         updated_at = now()
       RETURNING id`,
      [
        a.reference,
        prodId,
        a.productCode,
        applicantId,
        beneficiaryId,
        demoBankId,
        a.type,
        a.amount,
        a.contractReference,
        a.contractTitle,
        a.tenderValue,
        a.effectiveDate,
        a.expiryDate,
        a.status,
        a.issuerDecisionStatus,
        a.issuanceConfirmationStatus,
        a.registryStatus,
        a.deliveryStatus,
        a.status !== "PENDING_MAKER" ? makerUserId : null,
        a.status === "PENDING_ISSUANCE_CONFIRMATION" || a.status === "DELIVERED_TO_BENEFICIARY" ? checkerUserId : null,
        a.status === "PENDING_ISSUANCE_CONFIRMATION" || a.status === "DELIVERED_TO_BENEFICIARY" ? approverUserId : null,
        applicantUserId,
      ],
    );
    appIds.set(a.reference, rows[0].id);
  }

  const issuedAppId = appIds.get("APP-2026-DEMO1")!;
  const docHash = createHash("sha256").update("EDGN-2026-DEMO01|8750000|DPA/INFRA/2026/017").digest("hex");

  const confRes = await pool.query<{ id: string }>(
    `INSERT INTO issuance_confirmation
       (reference, application_id, institution_id, issuer_instrument_ref, confirmation_id,
        source_channel, applicant_name, beneficiary_name, product_code, amount, currency,
        effective_date, expiry_date, document_digest, signature_evidence, validation_status,
        confirmed_by_user_id, validated_at)
     VALUES ('NGELP-CONF-2026-000001',$1,$2,'BG-2026-DEMO01','ISS-CONF-DEMO01','SANDBOX_ADAPTER',
             'ABC Construction PLC','Demo Procurement Authority','PERFORMANCE_GUARANTEE',8750000,'ETB',
             '2026-09-10','2027-09-09',$3,'{"algorithm":"RSA-SHA256-ISSUER","signatureValid":true}'::jsonb,
             'VALIDATED',$4,now())
     ON CONFLICT (institution_id, confirmation_id) DO UPDATE SET validation_status = 'VALIDATED'
     RETURNING id`,
    [issuedAppId, demoBankId, docHash, approverUserId],
  );

  const gRes = await pool.query<{ id: string }>(
    `INSERT INTO guarantee
       (reference, verification_reference, application_id, product_id, issuer_guarantee_number,
        issuer_confirmation_ref, issuance_confirmation_id, applicant_name, applicant_institution_id, beneficiary_name,
        beneficiary_institution_id, issuer_name, issuer_institution_id, guarantee_type, amount,
        currency, status, registry_status, lifecycle_status, delivery_status, discharge_status,
        issue_date, effective_date, expiry_date, branch, contract_reference, contract_title,
        version, signature_status, document_hash, signed_by_user_id, signed_at, delivered_at)
     VALUES ('EDGN-2026-DEMO01','EDGN-V-2026-DEMO01',$1,$2,'BG-2026-DEMO01','ISS-CONF-DEMO01',$3,
             'ABC Construction PLC',$4,'Demo Procurement Authority',$5,'Demo Commercial Bank',$6,
             'Performance Guarantee',8750000,'ETB','ACTIVE','REGISTERED','ACTIVE','DELIVERED','NOT_DISCHARGED',
             '2026-09-10','2026-09-10','2027-09-09','Head Office Guarantee Desk','DPA/INFRA/2026/017',
             'Addis Ring Road Corridor Package 17',1,'SIGNED',$7,$8,now(),now())
     ON CONFLICT (reference) DO UPDATE SET
       beneficiary_institution_id = EXCLUDED.beneficiary_institution_id,
       issuance_confirmation_id = EXCLUDED.issuance_confirmation_id,
       registry_status = 'REGISTERED',
       document_hash = COALESCE(guarantee.document_hash, EXCLUDED.document_hash)
     RETURNING id`,
    [
      issuedAppId,
      productIds.get("PERFORMANCE_GUARANTEE") ?? null,
      confRes.rows[0].id,
      applicantId,
      beneficiaryId,
      demoBankId,
      docHash,
      approverUserId,
    ],
  );
  const guaranteeId = gRes.rows[0].id;

  await pool.query(
    `INSERT INTO guarantee_version
       (guarantee_id, version_no, change_type, amount, effective_date, expiry_date,
        terms_snapshot, document_hash, signed_by_user_id, reason)
     VALUES ($1,1,'ISSUANCE',8750000,'2026-09-10','2027-09-09',$2::jsonb,$3,$4,'Initial authorized issuance')
     ON CONFLICT (guarantee_id, version_no) DO NOTHING`,
    [
      guaranteeId,
      JSON.stringify({ reference: "EDGN-2026-DEMO01", amount: 8750000, currency: "ETB" }),
      docHash,
      approverUserId,
    ],
  );

  const existingIntegrations = await pool.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM integration_config",
  );
  if ((existingIntegrations.rows[0]?.count ?? 0) === 0) {
    await pool.query(
      `INSERT INTO integration_config (institution_id, adapter_type, provider_name, mode, status)
       VALUES
         ($1, 'BANK_CORE', 'Demo Commercial Bank Core Adapter', 'NOT_CONFIGURED', 'NOT_CONFIGURED'),
         (NULL, 'EGP', 'National Public Procurement (e-GP)', 'NOT_CONFIGURED', 'NOT_CONFIGURED'),
         (NULL, 'DIGITAL_SIGNATURE', 'National PKI Trust Service', 'NOT_CONFIGURED', 'NOT_CONFIGURED'),
         (NULL, 'IDENTITY', 'Fayda / Institutional OIDC Provider', 'NOT_CONFIGURED', 'NOT_CONFIGURED'),
         (NULL, 'PAYMENT', 'National Payment Switch Adapter', 'NOT_CONFIGURED', 'NOT_CONFIGURED')`,
      [demoBankId],
    );
  }

  const existingDispute = await pool.query(
    "SELECT id FROM dispute WHERE case_number = 'DSP-2026-DEMO01' LIMIT 1",
  );
  if (!existingDispute.rows[0]) {
    await pool.query(
      `INSERT INTO dispute
         (case_number, guarantee_id, institution_id, opened_by_user_id, dispute_type, subject, description, status, priority)
       VALUES ('DSP-2026-DEMO01',$1,$2,$3,'Contract Milestone Clarification',
               'Milestone completion date alignment inquiry',
               'Controlled demo dispute record for evidence and case-room verification.','OPEN','NORMAL')`,
      [guaranteeId, beneficiaryId, beneficiaryUserId],
    );
  }

  await pool.query(
    `INSERT INTO notification (institution_id, category, title, message, href, entity_type, entity_id)
     SELECT $1, 'workflow', 'Demo workspace ready', 'Controlled NGELP demonstration records seeded in Neon PostgreSQL.', '/applicant', 'guarantee', $2
     WHERE NOT EXISTS (SELECT 1 FROM notification WHERE institution_id = $1)`,
    [applicantId, guaranteeId],
  );

  await pool.query(
    `INSERT INTO audit_event (actor_email, action, entity_type, detail, authorization_outcome)
     VALUES ('seed@ngelp.local','DEMO_DATA_SEEDED','platform','Controlled demo institutions, users, products, and sample guarantee seeded','ALLOWED')`,
  );

  console.log("Controlled demo seed complete.");
  await pool.end();
}

main().catch(async (error) => {
  console.error("Seed failed:", error);
  await pool.end();
  process.exit(1);
});
