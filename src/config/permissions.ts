import type { DemoRoleId } from "@/types";

export type Permission =
  | "create"
  | "read"
  | "update"
  | "delete"
  | "review"
  | "approve"
  | "verify";

export interface ModulePermissions {
  [module: string]: Permission[];
}

export const rolePermissions: Record<DemoRoleId, ModulePermissions> = {
  "super-admin": {
    guarantees: ["read", "review"],
    claims: ["read", "review"],
    banks: ["read", "review"],
    branches: ["read", "review"],
    approvalMatrix: ["read", "review"],
    slaRules: ["read", "review"],
    users: ["read"],
    audit: ["read"],
    integrations: ["read"],
    reports: ["read"],
    legalhold: ["read"],
    evidence: ["read"],
    judicial: ["read"],
  },
  regulator: {
    guarantees: ["read"],
    claims: ["read"],
    banks: ["read"],
    users: ["read"],
    audit: ["read"],
    reports: ["read"],
    integrations: ["read"],
    legalhold: ["read"],
    evidence: ["read"],
    judicial: ["read"],
  },
  support: {
    support: ["read", "create", "update", "review"],
    users: ["read"],
    audit: ["read"],
  },
  finance: {
    billing: ["read", "create", "update", "approve"],
    tariffs: ["read", "create", "update", "approve"],
    reports: ["read"],
    audit: ["read"],
  },
  "bank-admin": {
    guarantees: ["create", "read", "update", "review"],
    claims: ["read", "update", "review"],
    cashmargin: ["create", "read", "update", "approve"],
    legalhold: ["create", "read", "update", "review", "approve"],
    evidence: ["create", "read", "verify", "delete"],
    judicial: ["create", "read", "update"],
    branches: ["create", "read", "update", "delete"],
    approvalMatrix: ["create", "read", "update"],
    slaRules: ["create", "read", "update"],
    users: ["create", "read", "update", "delete"],
    roles: ["create", "read", "update"],
    reports: ["read"],
  },
  "bank-maker": {
    guarantees: ["create", "read", "update"],
    applications: ["create", "read", "update"],
    documents: ["create", "read", "update"],
    cashmargin: ["create", "read"],
    legalhold: ["create", "read"],
    evidence: ["create", "read"],
  },
  "bank-checker": {
    guarantees: ["read", "review"],
    applications: ["read", "update", "review"],
    documents: ["read", "verify"],
    cashmargin: ["read", "approve"],
    legalhold: ["read", "review"],
    evidence: ["read", "verify"],
  },
  "bank-approver": {
    guarantees: ["read", "review", "approve"],
    applications: ["read", "review", "approve"],
    signatures: ["read", "approve"],
    cashmargin: ["read", "approve"],
    legalhold: ["read", "review", "approve"],
    evidence: ["read", "verify", "delete"],
    judicial: ["create", "read", "update"],
  },
  applicant: {
    guarantees: ["create", "read", "update"],
    applications: ["create", "read", "update", "delete"],
    documents: ["create", "read", "update"],
    evidence: ["create", "read"],
  },
  beneficiary: {
    guarantees: ["read"],
    claims: ["create", "read"],
    documents: ["read", "create"],
    evidence: ["create", "read"],
  },
};

export function hasPermission(
  role: DemoRoleId,
  module: string,
  permission: string,
): boolean {
  const modules = rolePermissions[role];
  if (!modules) return false;
  const perms = modules[module];
  if (!perms) return false;
  return perms.includes(permission as Permission);
}

export function getModulePermissions(
  role: DemoRoleId,
  module: string,
): Permission[] {
  return rolePermissions[role]?.[module] ?? [];
}
