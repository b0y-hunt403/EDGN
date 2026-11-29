/*
 * Local demo account reference.
 *
 * These are the identities seeded into Neon by `api/scripts/seed.ts`. Sign-in is still verified by
 * the NestJS API against the stored BCrypt hashes; this list only documents the credentials for
 * presenters.
 */

import type { DemoRoleId } from "@/types";

export interface DemoAccount {
  roleId: DemoRoleId;
  email: string;
  password: string;
  label: string;
  description: string;
}

export const DEMO_PASSWORD = "Demo#2026";

export const demoAccounts: DemoAccount[] = [
  {
    roleId: "applicant",
    email: "applicant@ecwexample.test",
    password: DEMO_PASSWORD,
    label: "Applicant",
    description: "Example Construction Works PLC",
  },
  {
    roleId: "beneficiary",
    email: "beneficiary@erpaexample.test",
    password: DEMO_PASSWORD,
    label: "Beneficiary",
    description: "Example Regional Procurement Authority",
  },
  {
    roleId: "bank-maker",
    email: "maker@dbexample.test",
    password: DEMO_PASSWORD,
    label: "Issuer Maker",
    description: "Development Bank of Example",
  },
  {
    roleId: "bank-checker",
    email: "checker@dbexample.test",
    password: DEMO_PASSWORD,
    label: "Issuer Checker",
    description: "Development Bank of Example",
  },
  {
    roleId: "bank-approver",
    email: "approver@dbexample.test",
    password: DEMO_PASSWORD,
    label: "Issuer Approver",
    description: "Development Bank of Example",
  },
  {
    roleId: "bank-approver",
    email: "signatory@dbexample.test",
    password: DEMO_PASSWORD,
    label: "Issuer Signatory",
    description: "Development Bank of Example",
  },
  {
    roleId: "super-admin",
    email: "operator@ngelp.local",
    password: DEMO_PASSWORD,
    label: "Platform Operator",
    description: "NEXT-LEVEL TECHNOLOGIES PLC",
  },
  {
    roleId: "regulator",
    email: "regulator@eraexample.test",
    password: DEMO_PASSWORD,
    label: "Regulator",
    description: "Example Regulatory Authority",
  },
];

export function findDemoAccountByEmail(email: string): DemoAccount | undefined {
  const clean = email.trim().toLowerCase();
  return demoAccounts.find((account) => account.email.toLowerCase() === clean);
}
