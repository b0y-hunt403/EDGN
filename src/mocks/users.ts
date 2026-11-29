import type { DemoRoleId, DemoUser, PortalId } from "@/types";

interface RoleMeta {
  id: DemoRoleId;
  label: string;
  user: string;
  description: string;
  portal: PortalId;
}

export const roles: RoleMeta[] = [
  { id: "super-admin", label: "Platform Operator", user: "Platform Operator", description: "Runs the NGELP platform and institution onboarding.", portal: "admin" },
  { id: "regulator", label: "Regulator", user: "Dev Regulator", description: "Mandate-based oversight, audit and reporting access.", portal: "admin" },
  { id: "bank-admin", label: "Institution Admin", user: "Dev Institution Admin", description: "Manages issuer users, branches and configuration.", portal: "bank" },
  { id: "bank-maker", label: "Issuer Maker", user: "Dev Issuer Maker", description: "Creates and submits guarantee requests.", portal: "bank" },
  { id: "bank-checker", label: "Issuer Checker", user: "Dev Issuer Checker", description: "Reviews and validates guarantee requests.", portal: "bank" },
  { id: "bank-approver", label: "Issuer Approver", user: "Dev Issuer Approver", description: "Approves requests and authorizes issuance.", portal: "bank" },
  { id: "applicant", label: "Applicant", user: "Dev Applicant", description: "Requests and manages guarantees with issuers.", portal: "applicant" },
  { id: "beneficiary", label: "Beneficiary", user: "Dev Beneficiary", description: "Receives, verifies and claims guarantees.", portal: "beneficiary" },
];

function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("");
}

export const roleLabels: Record<DemoRoleId, string> = {
  "super-admin": "Platform Operator",
  regulator: "Regulator",
  "bank-admin": "Institution Admin",
  "bank-maker": "Issuer Maker",
  "bank-checker": "Issuer Checker",
  "bank-approver": "Issuer Approver",
  applicant: "Applicant",
  beneficiary: "Beneficiary",
};

export const demoUsers: Record<DemoRoleId, DemoUser> = {
  "super-admin": {
    id: "usr-super",
    name: "Platform Operator",
    initials: initials("Platform Operator"),
    title: "NGELP Operations",
    organization: "NEXT-LEVEL TECHNOLOGIES PLC",
    email: "operator@ngelp.local",
    location: "Addis Ababa",
    roleId: "super-admin",
    portal: "admin",
  },
  regulator: {
    id: "usr-regulator",
    name: "Dev Regulator",
    initials: initials("Dev Regulator"),
    title: "Oversight Officer",
    organization: "Example Regulatory Authority",
    email: "regulator@eraexample.test",
    location: "Addis Ababa",
    roleId: "regulator",
    portal: "admin",
  },
  "bank-admin": {
    id: "usr-bankadmin",
    name: "Dev Institution Admin",
    initials: initials("Dev Institution Admin"),
    title: "Institution Administrator",
    organization: "Development Bank of Example",
    email: "admin@dbexample.test",
    location: "Addis Ababa",
    roleId: "bank-admin",
    portal: "bank",
  },
  "bank-maker": {
    id: "usr-maker",
    name: "Dev Issuer Maker",
    initials: initials("Dev Issuer Maker"),
    title: "Guarantee Officer",
    organization: "Development Bank of Example",
    email: "maker@dbexample.test",
    location: "Addis Ababa",
    roleId: "bank-maker",
    portal: "bank",
  },
  "bank-checker": {
    id: "usr-checker",
    name: "Dev Issuer Checker",
    initials: initials("Dev Issuer Checker"),
    title: "Senior Officer",
    organization: "Development Bank of Example",
    email: "checker@dbexample.test",
    location: "Addis Ababa",
    roleId: "bank-checker",
    portal: "bank",
  },
  "bank-approver": {
    id: "usr-approver",
    name: "Dev Issuer Approver",
    initials: initials("Dev Issuer Approver"),
    title: "Head of Guarantees",
    organization: "Development Bank of Example",
    email: "approver@dbexample.test",
    location: "Addis Ababa",
    roleId: "bank-approver",
    portal: "bank",
  },
  applicant: {
    id: "usr-app",
    name: "Dev Applicant",
    initials: initials("Dev Applicant"),
    title: "Finance Manager",
    organization: "Example Construction Works PLC",
    email: "applicant@ecwexample.test",
    location: "Addis Ababa",
    roleId: "applicant",
    portal: "applicant",
  },
  beneficiary: {
    id: "usr-ben",
    name: "Dev Beneficiary",
    initials: initials("Dev Beneficiary"),
    title: "Procurement Officer",
    organization: "Example Regional Procurement Authority",
    email: "beneficiary@erpaexample.test",
    location: "Addis Ababa",
    roleId: "beneficiary",
    portal: "beneficiary",
  },
};
