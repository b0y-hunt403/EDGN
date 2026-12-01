import type {
  Application,
  ApprovalMatrix,
  AuditEvent,
  Bank,
  BankBranch,
  BankRole,
  BankUser,
  Claim,
  CourtCase,
  DigitalSignature,
  Dispute,
  Guarantee,
  IntegrationRecord,
  NotificationRecord,
  Organization,
  SlaRule,
} from "@/types";

export interface DemoData {
  applications: Application[];
  auditLogs: AuditEvent[];
  banks: Bank[];
  bankBranches: BankBranch[];
  bankUsers: BankUser[];
  bankRoles: BankRole[];
  approvalMatrices: ApprovalMatrix[];
  slaRules: SlaRule[];
  claims: Claim[];
  courtCases: CourtCase[];
  disputes: Dispute[];
  guarantees: Guarantee[];
  integrations: IntegrationRecord[];
  notifications: NotificationRecord[];
  organizations: Organization[];
  signatures: DigitalSignature[];
}

export const demoService = {
  load(): Promise<DemoData> {
    return Promise.resolve({
      applications: [],
      auditLogs: [],
      banks: [],
      bankBranches: [],
      bankUsers: [],
      bankRoles: [],
      approvalMatrices: [],
      slaRules: [],
      claims: [],
      courtCases: [],
      disputes: [],
      guarantees: [],
      integrations: [],
      notifications: [],
      organizations: [],
      signatures: [],
    });
  },
};
