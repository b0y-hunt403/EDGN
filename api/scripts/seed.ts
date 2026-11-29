import "dotenv/config";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as bcrypt from "bcryptjs";
import { Pool } from "pg";

const DEMO_PASSWORD = "Demo#2026";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes("sslmode=require")
    ? { rejectUnauthorized: false }
    : undefined,
});

interface InstitutionSeed {
  code: string;
  legalName: string;
  tradingName: string;
  type: string;
  registrationNumber: string;
  contactEmail: string;
  contactPhone: string;
  region: string;
  city: string;
}

const institutions: InstitutionSeed[] = [
  {
    code: "NLT-OPS",
    legalName: "NEXT-LEVEL TECHNOLOGIES PLC",
    tradingName: "NGELP Platform Operator",
    type: "PLATFORM_OPERATOR",
    registrationNumber: "NLT-REG-001",
    contactEmail: "operations@ngelp.local",
    contactPhone: "+251115000001",
    region: "Addis Ababa",
    city: "Addis Ababa",
  },
  {
    code: "DEMA-ISSUER-1",
    legalName: "Development Bank of Example",
    tradingName: "Demo Bank",
    type: "ISSUER",
    registrationNumber: "DBE-REG-001",
    contactEmail: "guarantees@dbexample.test",
    contactPhone: "+251115000002",
    region: "Addis Ababa",
    city: "Addis Ababa",
  },
  {
    code: "DEMO-APPLICANT",
    legalName: "Example Construction Works PLC",
    tradingName: "ECW",
    type: "APPLICANT_ORGANIZATION",
    registrationNumber: "ECW-REG-001",
    contactEmail: "guarantees@ecwexample.test",
    contactPhone: "+251115000003",
    region: "Addis Ababa",
    city: "Addis Ababa",
  },
  {
    code: "DEMO-BENEFICIARY",
    legalName: "Example Regional Procurement Authority",
    tradingName: "ERPA",
    type: "BENEFICIARY",
    registrationNumber: "ERPA-REG-001",
    contactEmail: "guarantees@erpaexample.test",
    contactPhone: "+251115000004",
    region: "Oromia",
    city: "Addis Ababa",
  },
  {
    code: "DEMO-REGULATOR",
    legalName: "Example Regulatory Authority",
    tradingName: "ERA",
    type: "REGULATOR",
    registrationNumber: "ERA-REG-001",
    contactEmail: "oversight@eraexample.test",
    contactPhone: "+251115000005",
    region: "Addis Ababa",
    city: "Addis Ababa",
  },
];

interface UserSeed {
  email: string;
  phone: string;
  fullName: string;
  jobTitle: string;
  roleCode: string;
  institutionCode: string;
}

const users: UserSeed[] = [
  {
    email: "operator@ngelp.local",
    phone: "+251911000001",
    fullName: "Platform Operator",
    jobTitle: "NGELP Operations",
    roleCode: "PLATFORM_OPERATOR",
    institutionCode: "NLT-OPS",
  },
  {
    email: "maker@dbexample.test",
    phone: "+251911000002",
    fullName: "Dev Issuer Maker",
    jobTitle: "Guarantee Officer",
    roleCode: "ISSUER_MAKER",
    institutionCode: "DEMA-ISSUER-1",
  },
  {
    email: "checker@dbexample.test",
    phone: "+251911000003",
    fullName: "Dev Issuer Checker",
    jobTitle: "Senior Officer",
    roleCode: "ISSUER_CHECKER",
    institutionCode: "DEMA-ISSUER-1",
  },
  {
    email: "approver@dbexample.test",
    phone: "+251911000004",
    fullName: "Dev Issuer Approver",
    jobTitle: "Head of Guarantees",
    roleCode: "ISSUER_APPROVER",
    institutionCode: "DEMA-ISSUER-1",
  },
  {
    email: "signatory@dbexample.test",
    phone: "+251911000005",
    fullName: "Dev Issuer Signatory",
    jobTitle: "Authorized Signatory",
    roleCode: "ISSUER_SIGNATORY",
    institutionCode: "DEMA-ISSUER-1",
  },
  {
    email: "applicant@ecwexample.test",
    phone: "+251911000006",
    fullName: "Dev Applicant",
    jobTitle: "Finance Manager",
    roleCode: "APPLICANT",
    institutionCode: "DEMO-APPLICANT",
  },
  {
    email: "beneficiary@erpaexample.test",
    phone: "+251911000007",
    fullName: "Dev Beneficiary",
    jobTitle: "Procurement Officer",
    roleCode: "BENEFICIARY_OFFICER",
    institutionCode: "DEMO-BENEFICIARY",
  },
  {
    email: "regulator@eraexample.test",
    phone: "+251911000008",
    fullName: "Dev Regulator",
    jobTitle: "Oversight Officer",
    roleCode: "REGULATOR",
    institutionCode: "DEMO-REGULATOR",
  },
];

async function main(): Promise<void> {
  const schema = readFileSync(join(__dirname, "..", "sql", "schema.sql"), "utf8");
  await pool.query(schema);
  console.log("Schema ensured.");

  const institutionIds = new Map<string, string>();
  for (const institution of institutions) {
    const { rows } = await pool.query(
      `INSERT INTO institution
         (code, legal_name, trading_name, institution_type, status, registration_number,
          contact_email, contact_phone, region, city)
       VALUES ($1,$2,$3,$4,'ACTIVE',$5,$6,$7,$8,$9)
       ON CONFLICT (code) DO UPDATE SET
         legal_name = EXCLUDED.legal_name,
         trading_name = EXCLUDED.trading_name,
         institution_type = EXCLUDED.institution_type,
         status = 'ACTIVE',
         contact_email = EXCLUDED.contact_email,
         contact_phone = EXCLUDED.contact_phone,
         updated_at = now()
       RETURNING id`,
      [
        institution.code,
        institution.legalName,
        institution.tradingName,
        institution.type,
        institution.registrationNumber,
        institution.contactEmail,
        institution.contactPhone,
        institution.region,
        institution.city,
      ],
    );
    institutionIds.set(institution.code, rows[0].id);
  }
  console.log(`Seeded ${institutions.length} institutions.`);

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const userIds = new Map<string, string>();
  for (const user of users) {
    const { rows } = await pool.query(
      `INSERT INTO platform_user
         (email, phone, password_hash, full_name, job_title, status, role_code, institution_id)
       VALUES ($1,$2,$3,$4,$5,'ACTIVE',$6,$7)
       ON CONFLICT (email) DO UPDATE SET
         phone = COALESCE(platform_user.phone, EXCLUDED.phone),
         password_hash = EXCLUDED.password_hash,
         full_name = EXCLUDED.full_name,
         job_title = EXCLUDED.job_title,
         status = 'ACTIVE',
         role_code = EXCLUDED.role_code,
         institution_id = EXCLUDED.institution_id,
         updated_at = now()
       RETURNING id`,
      [
        user.email,
        user.phone,
        passwordHash,
        user.fullName,
        user.jobTitle,
        user.roleCode,
        institutionIds.get(user.institutionCode),
      ],
    );
    userIds.set(user.email, rows[0].id);
  }
  console.log(`Seeded ${users.length} users (password: ${DEMO_PASSWORD}).`);

  const applicantId = institutionIds.get("DEMO-APPLICANT")!;
  const issuerId = institutionIds.get("DEMA-ISSUER-1")!;
  const beneficiaryId = institutionIds.get("DEMO-BENEFICIARY")!;
  const applicantUserId = userIds.get("applicant@ecwexample.test")!;

  const applications = [
    {
      reference: "APP-2026-0001",
      applicant: "Example Construction Works PLC",
      beneficiary: "Example Regional Procurement Authority",
      type: "Performance Guarantee",
      amount: 8_750_000,
      contractReference: "ERPA/URP/W-17/2026",
      contractTitle: "Akaki Kaliti Urban Road Package 17",
      tenderValue: 87_500_000,
      effectiveDate: "2026-09-10",
      expiryDate: "2027-09-09",
      status: "UNDER_REVIEW",
    },
    {
      reference: "APP-2026-0002",
      applicant: "Example Construction Works PLC",
      beneficiary: "Example Regional Procurement Authority",
      type: "Bid/Tender Guarantee",
      amount: 1_250_000,
      contractReference: "ERPA/PROC/NCB/2026/041",
      contractTitle: "Regional Health Centre Construction",
      tenderValue: 25_000_000,
      effectiveDate: "2026-10-01",
      expiryDate: "2027-03-31",
      status: "SUBMITTED",
    },
    {
      reference: "APP-2026-0003",
      applicant: "Example Construction Works PLC",
      beneficiary: "Example Regional Procurement Authority",
      type: "Advance Payment Guarantee",
      amount: 4_200_000,
      contractReference: "ERPA/OPS/2026/018",
      contractTitle: "Water Treatment Plant Upgrade",
      tenderValue: 42_000_000,
      effectiveDate: "2026-08-15",
      expiryDate: "2027-08-14",
      status: "APPROVED",
    },
    {
      reference: "APP-2026-0004",
      applicant: "Example Construction Works PLC",
      beneficiary: "Example Regional Procurement Authority",
      type: "Retention Guarantee",
      amount: 640_000,
      contractReference: "ERPA/RET/2026/009",
      contractTitle: "Municipal Drainage Rehabilitation",
      tenderValue: 12_800_000,
      effectiveDate: "2026-11-01",
      expiryDate: "2027-10-31",
      status: "DRAFT",
    },
    {
      reference: "APP-2026-0005",
      applicant: "Example Construction Works PLC",
      beneficiary: "Example Regional Procurement Authority",
      type: "Payment Guarantee",
      amount: 2_100_000,
      contractReference: "ERPA/PAY/2026/003",
      contractTitle: "School Furniture Supply",
      tenderValue: 21_000_000,
      effectiveDate: "2026-07-01",
      expiryDate: "2027-06-30",
      status: "REJECTED",
    },
  ];

  for (const application of applications) {
    await pool.query(
      `INSERT INTO guarantee_application
         (reference, applicant_name, applicant_institution_id, beneficiary_name, issuer_name,
          issuer_institution_id, guarantee_type, amount, contract_reference, contract_title,
          tender_value, effective_date, expiry_date, status, submitted_by)
       VALUES ($1,$2,$3,$4,'Development Bank of Example',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       ON CONFLICT (reference) DO NOTHING`,
      [
        application.reference,
        application.applicant,
        applicantId,
        application.beneficiary,
        issuerId,
        application.type,
        application.amount,
        application.contractReference,
        application.contractTitle,
        application.tenderValue,
        application.effectiveDate,
        application.expiryDate,
        application.status,
        applicantUserId,
      ],
    );
  }
  console.log(`Seeded ${applications.length} applications.`);

  const guarantees = [
    {
      reference: "EDGN-2026-004871",
      verificationReference: "EDGN-V-2026-004871",
      applicationReference: "APP-2026-0001",
      type: "Performance Guarantee",
      amount: 4_250_000,
      contractReference: "ERPA/RD-CONST/2026/0142",
      contractTitle: "Bole Ring Road Drainage Rehabilitation",
      issueDate: "2026-08-03",
      expiryDate: "2027-08-02",
      status: "ACTIVE",
    },
    {
      reference: "GRT-2026-0001",
      verificationReference: "EDGN-V-2026-000001",
      applicationReference: "APP-2026-0003",
      type: "Advance Payment Guarantee",
      amount: 4_200_000,
      contractReference: "ERPA/OPS/2026/018",
      contractTitle: "Water Treatment Plant Upgrade",
      issueDate: "2026-08-15",
      expiryDate: "2027-08-14",
      status: "ACTIVE",
    },
    {
      reference: "GRT-2026-0002",
      verificationReference: "EDGN-V-2026-000002",
      applicationReference: "APP-2026-0001",
      type: "Performance Guarantee",
      amount: 8_750_000,
      contractReference: "ERPA/URP/W-17/2026",
      contractTitle: "Akaki Kaliti Urban Road Package 17",
      issueDate: "2026-09-10",
      expiryDate: "2027-09-09",
      status: "ACTIVE",
    },
    {
      reference: "GRT-2025-0014",
      verificationReference: "EDGN-V-2025-000014",
      applicationReference: null,
      type: "Bid/Tender Guarantee",
      amount: 900_000,
      contractReference: "ERPA/BID/2025/014",
      contractTitle: "Regional Road Maintenance Lot 2",
      issueDate: "2025-06-01",
      expiryDate: "2026-05-31",
      status: "EXPIRED",
    },
  ];

  for (const guarantee of guarantees) {
    const applicationRow = guarantee.applicationReference
      ? await pool.query(
          "SELECT id FROM guarantee_application WHERE reference = $1 LIMIT 1",
          [guarantee.applicationReference],
        )
      : { rows: [] as Array<{ id: string }> };

    await pool.query(
      `INSERT INTO guarantee
         (reference, verification_reference, application_id, applicant_name, applicant_institution_id, beneficiary_name,
          issuer_name, issuer_institution_id, guarantee_type, amount, status, issue_date, expiry_date,
          branch, contract_reference, contract_title, version, signature_status, public_visible_amount)
       VALUES ($1,$2,$3,'Example Construction Works PLC',$4,'Example Regional Procurement Authority',
               'Development Bank of Example',$5,$6,$7,$8,$9,$10,'Bole Branch',$11,$12,1,'SIGNED',TRUE)
       ON CONFLICT (reference) DO UPDATE SET
         verification_reference = COALESCE(guarantee.verification_reference, EXCLUDED.verification_reference),
         contract_reference = COALESCE(guarantee.contract_reference, EXCLUDED.contract_reference),
         contract_title = COALESCE(guarantee.contract_title, EXCLUDED.contract_title)`,
      [
        guarantee.reference,
        guarantee.verificationReference,
        applicationRow.rows[0]?.id ?? null,
        applicantId,
        issuerId,
        guarantee.type,
        guarantee.amount,
        guarantee.status,
        guarantee.issueDate,
        guarantee.expiryDate,
        guarantee.contractReference,
        guarantee.contractTitle,
      ],
    );
  }
  console.log(`Seeded ${guarantees.length} guarantees.`);

  const { rows: guaranteeRows } = await pool.query(
    "SELECT id, reference FROM guarantee ORDER BY reference LIMIT 1",
  );
  if (guaranteeRows[0]) {
    await pool.query(
      `INSERT INTO claim
         (reference, guarantee_id, guarantee_reference, claimant_name, amount, reason, status)
       VALUES ('CLM-2026-0001',$1,$2,'Example Regional Procurement Authority',1250000,
               'Contractor performance shortfall on the regional roads package.','UNDER_REVIEW')
       ON CONFLICT (reference) DO NOTHING`,
      [guaranteeRows[0].id, guaranteeRows[0].reference],
    );
  }

  await pool.query(
    `INSERT INTO audit_event (actor_email, action, entity_type, detail)
     VALUES ('seed@ngelp.local','DEMO_DATA_SEEDED','platform','Synthetic demonstration data loaded')`,
  );

  console.log("Seed complete.");
  await pool.end();
}

main().catch(async (error) => {
  console.error("Seed failed:", error);
  await pool.end();
  process.exit(1);
});
