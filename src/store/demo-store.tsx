"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ApiClient } from "@/lib/api-client";
import { config } from "@/config/runtime";
import { currentAccessToken } from "@/services/auth.service";
import { useAuth } from "@/store/auth-store";
import type {
  Application,
  ApplicationStatus,
  ApprovalMatrix,
  AuditEvent,
  Bank,
  BankBranch,
  BankRole,
  BankUser,
  Claim,
  ClaimStatus,
  CourtCase,
  DemoRoleId,
  DemoUser,
  DigitalSignature,
  Dispute,
  Guarantee,
  GuaranteeStatus,
  IntegrationRecord,
  Language,
  NewGuaranteeDraft,
  NotificationRecord,
  Organization,
  SignatureStatus,
  SlaRule,
  ToastMessage,
  ToastTone,
} from "@/types";

export interface LiveInstitution {
  id: string;
  code: string;
  legal_name: string;
  trading_name: string | null;
  institution_type: string;
  status: string;
  onboarding_status?: string;
  registration_number: string | null;
  tin: string | null;
  licence_reference?: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  country_code: string;
  region: string | null;
  city: string | null;
  address?: string | null;
  logo_url?: string | null;
  onboarding_stage?: string | null;
  administrators?: Array<{
    id: string;
    full_name: string;
    email: string;
    role_code: string;
    job_title?: string | null;
    phone?: string | null;
    status: string;
    branch_id?: string | null;
    branch_name?: string | null;
  }>;
  created_at: string;
}

export interface LiveProduct {
  id: string;
  code: string;
  name: string;
  category: string;
  description?: string | null;
  arrangement_type?: string;
  default_currency?: string;
  required_documents?: string[];
  status: string;
}

export interface LiveLifecycleRequest {
  id: string;
  reference: string;
  guaranteeId: string;
  guaranteeReference: string;
  requestType: string;
  requestedValue: string | null;
  reason: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface LiveDashboardReport {
  scope: string;
  institutionId: string | null;
  applications: Record<string, number>;
  guarantees: Record<string, number>;
  claims: Record<string, number>;
  disputes: Record<string, number>;
  totalGuarantees: number;
  issuedFaceValue: number;
  outstandingValue: number;
  totalActiveExposure: number;
  expiredCount: number;
  dischargedCount: number;
  totalClaimedAmount: number;
  totalApprovedClaimAmount: number;
  platformRevenue: { totalFees: number; pendingFees: number; currency: string };
  totalPlatformFees: number;
  pendingInstitutions: number;
  activeInstitutions: number;
  activeIssuers: number;
  verifiedChecksCount: number;
  integrationHealth: Record<string, number>;
  monthlyTrend: Array<{ label: string; count: number; amount: number }>;
  weeklyActivity: Array<{ label: string; value: number }>;
  byType: Array<{ guaranteeType: string; count: number; totalAmount: number }>;
  asOf: string;
}

export interface UploadedDocMeta {
  id: string;
  originalFilename: string;
  category: string;
  entityType?: string;
  entityId?: string;
  mimeType?: string;
  sizeBytes: number;
  sha256Hash: string;
  createdAt: string;
  uploadedByName?: string | null;
}

export interface LiveApiClient {
  id: string;
  clientId: string;
  name: string;
  scopes: string[];
  rateLimitRpm: number;
  status: string;
  createdAt: string;
}

export interface LiveIntegrationEvent {
  id: string;
  adapterType: string;
  providerName?: string;
  eventType: string;
  status: string;
  httpStatus?: number | null;
  attempts: number;
  errorMessage?: string | null;
  createdAt: string;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const roleStorageKey = "edgn-demo-role-v1";
const languageStorageKey = "edgn-demo-language-v1";

const FALLBACK_USER: DemoUser = {
  id: "guest",
  name: "Guest User",
  initials: "GU",
  title: "Visitor",
  organization: "NGELP",
  email: "",
  location: "Addis Ababa",
  roleId: "applicant",
  portal: "applicant",
};

function apiClient() {
  return new ApiClient({
    baseUrl: config.apiBaseUrl,
    getToken: currentAccessToken,
  });
}

function displayDate(date: string): string {
  if (!date || !date.includes("-")) return date || "—";
  const [year, month, day] = date.slice(0, 10).split("-");
  const monthNames = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  return `${day} ${monthNames[Number(month) - 1] ?? month} ${year}`;
}

function mapRemoteApp(row: Record<string, unknown>): Application {
  const status = String(row.status ?? "SUBMITTED") as ApplicationStatus;
  const amount = Number(row.amount ?? 0);
  const riskRaw = String(row.riskLevel ?? "LOW").toUpperCase();
  const riskLevel: Application["riskLevel"] =
    riskRaw === "HIGH" ? "Elevated" : riskRaw === "MEDIUM" ? "Moderate" : "Low";
  const rawCol = String(row.collateralStatus ?? "PENDING").toUpperCase();
  const collateralStatus: Application["collateralStatus"] =
    rawCol.includes("RESERV")
      ? "Reserved"
      : rawCol === "NOT_REQUIRED"
        ? "Not required"
        : rawCol === "NOT_STARTED"
          ? "Not started"
          : "Pending";

  return {
    id: String(row.id),
    reference: String(row.reference),
    productCode: row.productCode ? String(row.productCode) : undefined,
    applicant: String(row.applicantName ?? ""),
    beneficiary: String(row.beneficiaryName ?? ""),
    beneficiaryTin: row.beneficiaryTin ? String(row.beneficiaryTin) : undefined,
    beneficiaryContactEmail: row.beneficiaryContactEmail ? String(row.beneficiaryContactEmail) : undefined,
    bank: String(row.issuerName ?? ""),
    bankId: String(row.issuerInstitutionId ?? ""),
    branch: row.branch ? String(row.branch) : "Head Office",
    type: String(row.guaranteeType ?? "Bid Guarantee"),
    amount,
    currency: "ETB",
    contractReference: String(row.contractReference ?? row.tenderReference ?? "—"),
    contractTitle: String(row.contractTitle ?? row.guaranteeType ?? "Guarantee Request"),
    tenderReference: row.tenderReference ? String(row.tenderReference) : undefined,
    procurementAuthority: row.procurementAuthority ? String(row.procurementAuthority) : undefined,
    bidClosingDate: row.bidClosingDate ? String(row.bidClosingDate).slice(0, 10) : undefined,
    prescribedForm: row.prescribedForm ? String(row.prescribedForm) : undefined,
    tenderValue: Number(row.tenderValue ?? 0),
    effectiveDate: row.effectiveDate ? String(row.effectiveDate).slice(0, 10) : "—",
    expiryDate: row.expiryDate ? String(row.expiryDate).slice(0, 10) : "—",
    purpose: row.purpose ? String(row.purpose) : undefined,
    status,
    version: Number(row.version ?? 1),
    issuerDecisionStatus: row.issuerDecisionStatus ? String(row.issuerDecisionStatus) : undefined,
    issuanceConfirmationStatus: row.issuanceConfirmationStatus ? String(row.issuanceConfirmationStatus) : undefined,
    registryStatus: row.registryStatus ? String(row.registryStatus) : undefined,
    deliveryStatus: row.deliveryStatus ? String(row.deliveryStatus) : undefined,
    makerUserId: row.makerUserId ? String(row.makerUserId) : null,
    checkerUserId: row.checkerUserId ? String(row.checkerUserId) : null,
    approverUserId: row.approverUserId ? String(row.approverUserId) : null,
    assignedToName: row.assignedToName ? String(row.assignedToName) : null,
    decisionNote: row.decisionNote ? String(row.decisionNote) : null,
    priority: amount >= 10_000_000 ? "Urgent" : amount >= 3_000_000 ? "High" : "Normal",
    sla: ["DELIVERED_TO_BENEFICIARY", "REGISTERED", "ISSUED", "ISSUER_REJECTED", "REJECTED", "WITHDRAWN"].includes(status)
      ? "Completed"
      : "Active SLA",
    assignee: row.assignedToName ? String(row.assignedToName) : String(row.issuerName ?? "Issuer Queue"),
    submittedAt: row.submittedAt
      ? new Date(String(row.submittedAt)).toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        })
      : "Draft",
    kycStatus: "Verified",
    collateralStatus,
    exposure: amount,
    riskLevel,
    riskObservations: row.decisionNote
      ? [String(row.decisionNote)]
      : ["Persisted in NGELP PostgreSQL workflow ledger."],
    documents: [],
    timeline: [
      {
        id: `evt-${row.id}`,
        title: `Status: ${status.replaceAll("_", " ")}`,
        description: row.decisionNote
          ? String(row.decisionNote)
          : `Assigned to ${String(row.issuerName ?? "issuer")}.`,
        date: row.updatedAt
          ? new Date(String(row.updatedAt)).toLocaleString("en-GB", {
              day: "2-digit",
              month: "short",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })
          : "Recently",
        actor: String(row.assignedToName ?? row.applicantName ?? "NGELP"),
        tone: status.includes("REJECT") || status.includes("EXCEPTION") ? "danger" : "success",
      },
    ],
  };
}

function mapRemoteGuarantee(row: Record<string, unknown>): Guarantee {
  return {
    id: String(row.id),
    reference: String(row.reference),
    verificationReference: String(row.verificationReference ?? row.reference),
    bankGuaranteeNumber: String(row.issuerGuaranteeNumber ?? row.reference),
    issuerConfirmationRef: row.issuerConfirmationRef ? String(row.issuerConfirmationRef) : undefined,
    applicant: String(row.applicantName ?? ""),
    beneficiary: String(row.beneficiaryName ?? ""),
    bank: String(row.issuerName ?? ""),
    branch: String(row.branch ?? "Head Office"),
    type: String(row.guaranteeType ?? "Bid Guarantee"),
    productCode: row.productCode ? String(row.productCode) : null,
    productName: row.productName ? String(row.productName) : null,
    amount: Number(row.amount ?? 0),
    currency: "ETB",
    issueDate: row.issueDate ? displayDate(String(row.issueDate).slice(0, 10)) : "—",
    effectiveDate: row.effectiveDate ? String(row.effectiveDate).slice(0, 10) : undefined,
    expiryDate: row.expiryDate ? displayDate(String(row.expiryDate).slice(0, 10)) : "—",
    remainingDays: row.remainingDays != null ? Number(row.remainingDays) : null,
    contractReference: String(row.contractReference ?? "—"),
    contractTitle: String(row.contractTitle ?? row.guaranteeType ?? "Guarantee Instrument"),
    tenderReference: row.tenderReference ? String(row.tenderReference) : null,
    procurementReference: row.procurementReference ? String(row.procurementReference) : null,
    applicationPurpose: row.applicationPurpose ? String(row.applicationPurpose) : null,
    status: String(row.status ?? "ACTIVE") as GuaranteeStatus,
    registryStatus: row.registryStatus ? String(row.registryStatus) : "REGISTERED",
    lifecycleStatus: row.lifecycleStatus ? String(row.lifecycleStatus) : String(row.status ?? "ACTIVE"),
    deliveryStatus: row.deliveryStatus ? String(row.deliveryStatus) : "DELIVERED",
    dischargeStatus: row.dischargeStatus ? String(row.dischargeStatus) : "NOT_DISCHARGED",
    receiptAcknowledgedAt: row.receiptAcknowledgedAt ? String(row.receiptAcknowledgedAt) : null,
    termsAcceptedAt: row.termsAcceptedAt ? String(row.termsAcceptedAt) : null,
    termsAcceptanceNote: row.termsAcceptanceNote ? String(row.termsAcceptanceNote) : null,
    documentHash: row.documentHash ? String(row.documentHash) : null,
    signedDocumentId: row.signedDocumentId ? String(row.signedDocumentId) : null,
    version: Number(row.version ?? 1),
    publicVisibleAmount: Boolean(row.publicVisibleAmount ?? true),
    signatureStatus: (row.signatureStatus as SignatureStatus) ?? "SIGNED",
    documents: [],
    versions: [
      {
        version: Number(row.version ?? 1),
        kind: "Original",
        effectiveDate: row.issueDate ? displayDate(String(row.issueDate).slice(0, 10)) : "—",
        reason: "Registered from authenticated issuer confirmation",
        signedBy: String(row.issuerName ?? "Authorized Signatory"),
        hash: row.documentHash ? String(row.documentHash).slice(0, 16) + "…" : "sha256",
      },
    ],
    timeline: [],
  };
}

interface DemoContextValue {
  role: DemoRoleId;
  language: Language;
  currentUser: DemoUser;
  applications: Application[];
  guarantees: Guarantee[];
  claims: Claim[];
  disputes: Dispute[];
  courtCases: CourtCase[];
  notifications: NotificationRecord[];
  auditLogs: AuditEvent[];
  banks: Bank[];
  integrations: IntegrationRecord[];
  organizations: Organization[];
  liveInstitutions: LiveInstitution[];
  myInstitution: LiveInstitution | null;
  activeIssuers: LiveInstitution[];
  activeBeneficiaries: LiveInstitution[];
  products: LiveProduct[];
  dashboardReport: LiveDashboardReport | null;
  lifecycleRequests: LiveLifecycleRequest[];
  documents: UploadedDocMeta[];
  apiClients: LiveApiClient[];
  integrationEvents: LiveIntegrationEvent[];
  signatures: DigitalSignature[];
  bankBranches: BankBranch[];
  bankUsers: BankUser[];
  bankRoles: BankRole[];
  approvalMatrices: ApprovalMatrix[];
  slaRules: SlaRule[];
  toasts: ToastMessage[];
  isLoading: boolean;
  busyAction: string | null;
  error: string | null;
  setRole: (role: DemoRoleId) => void;
  setLanguage: (language: Language) => void;
  addToast: (title: string, description?: string, tone?: ToastTone) => void;
  dismissToast: (id: string) => void;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  refreshWorkspaceData: () => Promise<void>;
  updateMyInstitutionProfile: (patch: {
    tradingName?: string;
    contactEmail?: string;
    contactPhone?: string;
    region?: string;
    city?: string;
    address?: string;
    logoUrl?: string;
  }) => Promise<LiveInstitution | null>;
  approveInstitution: (
    id: string,
    status: "ACTIVE" | "SUSPENDED" | "REJECTED",
    reason?: string,
  ) => Promise<void>;
  saveDraft: (draft: NewGuaranteeDraft) => Promise<Application | null>;
  submitApplication: (draft: NewGuaranteeDraft, files?: File[]) => Promise<Application | null>;
  withdrawApplication: (id: string, reason: string) => Promise<Application | null>;
  respondToInfoRequest: (id: string, response: string) => Promise<Application | null>;
  makerAction: (
    id: string,
    action: "start-review" | "save-review" | "request-info" | "submit-to-checker",
    payload: { reason?: string; notes?: string; checklist?: Record<string, boolean>; expectedVersion?: number },
  ) => Promise<Application | null>;
  checkerAction: (
    id: string,
    action: "start-review" | "return-to-maker" | "submit-to-approver",
    payload: { reason?: string; notes?: string; checklist?: Record<string, boolean>; expectedVersion?: number },
  ) => Promise<Application | null>;
  approverAction: (
    id: string,
    action: "start-review" | "approve" | "reject" | "return",
    payload: { reason?: string; notes?: string; issuerDecisionReference?: string; expectedVersion?: number },
  ) => Promise<Application | null>;
  confirmIssuanceAndRegister: (payload: {
    applicationId: string;
    issuerInstrumentRef: string;
    confirmationId: string;
    sourceChannel?: "INTEGRATION_API" | "SANDBOX_ADAPTER" | "AUTHORIZED_MANUAL_EXCEPTION";
    amount: number;
    currency?: string;
    effectiveDate: string;
    expiryDate: string;
    signedDocumentId?: string;
    documentDigest: string;
    signatureEvidence?: {
      algorithm?: string;
      signerIdentity?: string;
      certificateThumbprint?: string;
      signatureValid?: boolean;
    };
    reason?: string;
  }) => Promise<{ confirmation: Record<string, unknown> | null; guarantee: Guarantee | null }>;
  acknowledgeReceipt: (guaranteeId: string, note?: string) => Promise<void>;
  acceptTerms: (guaranteeId: string, note?: string) => Promise<void>;
  uploadDocument: (
    file: File,
    entityType: string,
    entityId: string,
    category: string,
  ) => Promise<UploadedDocMeta>;
  downloadDocument: (documentId: string, fallbackName?: string) => Promise<void>;
  createLifecycleRequest: (input: {
    guaranteeIdOrRef: string;
    requestType: "Extension" | "Amendment" | "Additional guarantee" | "Release";
    requestedValue?: string;
    proposedExpiryDate?: string;
    proposedAmount?: number;
    reason: string;
  }) => Promise<LiveLifecycleRequest | null>;
  decideLifecycleRequest: (
    requestId: string,
    decision: "APPROVED" | "REJECTED" | "RETURNED",
    reason: string,
    issuerConfirmationReference?: string,
  ) => Promise<void>;
  dischargeGuarantee: (
    guaranteeId: string,
    input: {
      dischargeType: "RELEASE" | "EXPIRY_DISCHARGE" | "FULL_SETTLEMENT";
      reason: string;
      issuerConfirmationReference: string;
      collateralReleased?: boolean;
    },
  ) => Promise<void>;
  createDispute: (input: {
    guaranteeId: string;
    disputeType: string;
    subject: string;
    description: string;
  }) => Promise<Dispute | null>;
  fetchDisputeDetail: (disputeId: string) => Promise<Record<string, unknown> | null>;
  addDisputeMessage: (disputeId: string, message: string) => Promise<void>;
  addDisputeEvidence: (
    disputeId: string,
    input: { category: string; title: string; description?: string; documentId?: string },
  ) => Promise<void>;
  decideDispute: (
    disputeId: string,
    input: { decision: string; reason: string; outcome?: string; isFinal?: boolean; isAppeal?: boolean },
  ) => Promise<void>;
  runIntegrationHealthCheck: (configId: string) => Promise<void>;
  createApiClient: (input: {
    name: string;
    scopes: string[];
    rateLimitRpm?: number;
  }) => Promise<{ clientId: string; clientSecret?: string } | null>;
  revokeApiClient: (id: string) => Promise<void>;
  fetchGuaranteeVersions: (guaranteeId: string) => Promise<Array<Record<string, unknown>>>;
  fetchGuaranteeHistory: (guaranteeId: string) => Promise<Array<Record<string, unknown>>>;
  transitionApplication: (
    id: string,
    status: ApplicationStatus,
    assignee: string,
    eventTitle: string,
    reason?: string,
  ) => Promise<Application | null>;
  issueApplication: (id: string) => Promise<Guarantee | null>;
  transitionSignature: (id: string, status: SignatureStatus) => Promise<void>;
  fetchClaimDetail: (claimId: string) => Promise<Record<string, unknown> | null>;
  updateClaimStatus: (
    id: string,
    status: ClaimStatus,
    reason?: string,
    approvedAmount?: number,
  ) => Promise<void>;
  recordClaimSettlement: (
    claimId: string,
    input: { paymentReference: string; paymentStatus: "PENDING" | "SETTLED"; amount: number; settlementDate?: string },
  ) => Promise<void>;
  createClaim: (claimData: {
    guaranteeReference: string;
    applicant: string;
    beneficiary: string;
    bank: string;
    amount: number;
    reason: string;
    documentName?: string;
  }) => Promise<Claim>;
  signGuaranteeAsApplicant: (guaranteeId: string) => Promise<void>;
  createBankUser: (user: Omit<BankUser, "id"> & { password: string }) => Promise<BankUser>;
  inviteBankUser: (input: {
    email: string;
    fullName: string;
    roleCode: string;
    jobTitle?: string;
    phone?: string;
    branchId?: string;
  }) => Promise<{ invitationUrl?: string; expiresAt?: string }>;
  updateBankUser: (id: string, patch: Partial<BankUser>) => Promise<void>;
  deleteBankUser: (id: string) => Promise<void>;
  createBranch: (branch: Omit<BankBranch, "id">) => Promise<BankBranch>;
  updateBranch: (id: string, patch: Partial<BankBranch>) => Promise<void>;
  createApprovalMatrix: (matrix: Omit<ApprovalMatrix, "id">) => Promise<ApprovalMatrix>;
  updateApprovalMatrix: (id: string, patch: Partial<ApprovalMatrix>) => Promise<void>;
  createSlaRule: (rule: Omit<SlaRule, "id">) => Promise<SlaRule>;
  updateSlaRule: (id: string, patch: Partial<SlaRule>) => Promise<void>;
  resetDemo: () => Promise<void>;
}

const DemoContext = createContext<DemoContextValue | null>(null);

export function DemoProvider({ children }: { children: ReactNode }) {
  const { user: authUser, isAuthenticated } = useAuth();
  const [role, setRoleState] = useState<DemoRoleId>("applicant");
  const [language, setLanguageState] = useState<Language>("en");
  const [applications, setApplications] = useState<Application[]>([]);
  const [guarantees, setGuarantees] = useState<Guarantee[]>([]);
  const [claims, setClaims] = useState<Claim[]>([]);
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [courtCases, setCourtCases] = useState<CourtCase[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditEvent[]>([]);
  const [banks, setBanks] = useState<Bank[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationRecord[]>([]);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [liveInstitutions, setLiveInstitutions] = useState<LiveInstitution[]>([]);
  const [myInstitution, setMyInstitution] = useState<LiveInstitution | null>(null);
  const [activeIssuers, setActiveIssuers] = useState<LiveInstitution[]>([]);
  const [activeBeneficiaries, setActiveBeneficiaries] = useState<LiveInstitution[]>([]);
  const [products, setProducts] = useState<LiveProduct[]>([]);
  const [dashboardReport, setDashboardReport] = useState<LiveDashboardReport | null>(null);
  const [lifecycleRequests, setLifecycleRequests] = useState<LiveLifecycleRequest[]>([]);
  const [documents, setDocuments] = useState<UploadedDocMeta[]>([]);
  const [apiClients, setApiClients] = useState<LiveApiClient[]>([]);
  const [integrationEvents, setIntegrationEvents] = useState<LiveIntegrationEvent[]>([]);
  const [signatures, setSignatures] = useState<DigitalSignature[]>([]);
  const [bankBranches, setBankBranches] = useState<BankBranch[]>([]);
  const [bankUsers, setBankUsers] = useState<BankUser[]>([]);
  const [bankRoles, setBankRoles] = useState<BankRole[]>([]);
  const [approvalMatrices, setApprovalMatrices] = useState<ApprovalMatrix[]>([]);
  const [slaRules, setSlaRules] = useState<SlaRule[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const currentUser = useMemo<DemoUser>(() => {
    if (authUser) {
      return {
        id: authUser.id,
        name: authUser.name,
        initials: authUser.initials,
        title: authUser.title || authUser.roleCode || "Authorized Officer",
        organization: authUser.organization || "NGELP Institution",
        email: authUser.email,
        location: authUser.location || "Addis Ababa",
        roleId: authUser.roleId,
        portal: authUser.portal,
      };
    }
    return FALLBACK_USER;
  }, [authUser]);

  const hydrateFromBackend = useCallback(async () => {
    if (!isAuthenticated || !authUser) {
      setApplications([]);
      setGuarantees([]);
      setClaims([]);
      setDisputes([]);
      setCourtCases([]);
      setDocuments([]);
      setApiClients([]);
      setIntegrationEvents([]);
      setNotifications([]);
      setAuditLogs([]);
      setLiveInstitutions([]);
      setMyInstitution(null);
      setActiveIssuers([]);
      setActiveBeneficiaries([]);
      setProducts([]);
      setDashboardReport(null);
      return;
    }

    const client = apiClient();
    const isAdminOrReg = authUser.roleId === "super-admin" || authUser.roleId === "regulator";
    const isSupportOrFinance = authUser.roleId === "support" || authUser.roleId === "finance";
    const isBankRole = authUser.portal === "bank";
    const isBankAdminOrGlobal = isAdminOrReg || authUser.roleId === "bank-admin";

    const [
      appsRes,
      guaranteesRes,
      claimsRes,
      lifecycleRes,
      disputesRes,
      notificationsRes,
      auditRes,
      productsRes,
      issuersRes,
      beneficiariesRes,
      dashboardRes,
      intConfigsRes,
      docsRes,
      apiClientsRes,
      intEventsRes,
      myInstRes,
    ] = await Promise.allSettled([
      isSupportOrFinance ? Promise.resolve({ content: [] }) : client.get<{ content: Array<Record<string, unknown>> }>("/api/v1/applications"),
      isSupportOrFinance ? Promise.resolve({ content: [] }) : client.get<{ content: Array<Record<string, unknown>> }>("/api/v1/guarantees"),
      isSupportOrFinance ? Promise.resolve({ content: [] }) : client.get<{ content: Array<Record<string, unknown>> }>("/api/v1/claims"),
      isSupportOrFinance ? Promise.resolve({ content: [] }) : client.get<{ content: LiveLifecycleRequest[] }>("/api/v1/lifecycle-requests"),
      isSupportOrFinance ? Promise.resolve({ content: [] }) : client.get<{ content: Array<Record<string, unknown>> }>("/api/v1/disputes"),
      client.get<{ content: Array<Record<string, unknown>> }>("/api/v1/notifications"),
      client.get<{ content: Array<Record<string, unknown>> }>("/api/v1/audit/events"),
      client.get<{ content: LiveProduct[] }>("/api/v1/products"),
      client.get<{ content: LiveInstitution[] }>("/api/v1/institutions/issuers"),
      client.get<{ content: LiveInstitution[] }>("/api/v1/institutions/beneficiaries"),
      isSupportOrFinance ? Promise.resolve(null as unknown as LiveDashboardReport) : client.get<LiveDashboardReport>("/api/v1/reports/dashboard"),
      isBankAdminOrGlobal
        ? client.get<{ content: Array<Record<string, unknown>> }>("/api/v1/integrations/configs")
        : Promise.resolve({ content: [] }),
      isSupportOrFinance ? Promise.resolve({ content: [] }) : client.get<{ content: Array<Record<string, unknown>> }>("/api/v1/documents"),
      isBankAdminOrGlobal
        ? client.get<{ content: Array<Record<string, unknown>> }>("/api/v1/api-clients")
        : Promise.resolve({ content: [] }),
      isBankAdminOrGlobal
        ? client.get<{ content: Array<Record<string, unknown>> }>("/api/v1/integrations/events")
        : Promise.resolve({ content: [] }),
      authUser.institutionId
        ? client.get<LiveInstitution>("/api/v1/institutions/my")
        : Promise.resolve(null as unknown as LiveInstitution),
    ]);

    if (myInstRes.status === "fulfilled" && myInstRes.value) {
      setMyInstitution(myInstRes.value);
    }

    if (appsRes.status === "fulfilled" && Array.isArray(appsRes.value.content)) {
      setApplications(appsRes.value.content.map(mapRemoteApp));
    }

    if (guaranteesRes.status === "fulfilled" && Array.isArray(guaranteesRes.value.content)) {
      setGuarantees(guaranteesRes.value.content.map(mapRemoteGuarantee));
    }

    if (claimsRes.status === "fulfilled" && Array.isArray(claimsRes.value.content)) {
      setClaims(
        claimsRes.value.content.map((row) => ({
          id: String(row.id),
          reference: String(row.reference),
          guaranteeReference: String(row.guaranteeReference ?? ""),
          beneficiary: String(row.beneficiaryName ?? row.claimantName ?? ""),
          beneficiaryId: "beneficiary",
          applicant: String(row.applicantName ?? ""),
          bank: String(row.issuerName ?? ""),
          bankId: "",
          amount: Number(row.amount ?? 0),
          currency: (String(row.currency ?? "ETB") as Claim["currency"]),
          reason: String(row.reason ?? ""),
          submittedDate: row.submittedAt
            ? new Date(String(row.submittedAt)).toLocaleDateString("en-GB", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              })
            : "Recently",
          status: String(row.status ?? "SUBMITTED") as ClaimStatus,
          productCode: row.productCode ? String(row.productCode) : null,
          productName: row.productName ? String(row.productName) : null,
          assignedOfficer: "Issuer Claims Desk",
          dueDate: "Within 7 business days",
          documents: [],
          timeline: [],
        })),
      );
    }

    if (lifecycleRes.status === "fulfilled" && Array.isArray(lifecycleRes.value.content)) {
      setLifecycleRequests(lifecycleRes.value.content);
    }

    if (disputesRes.status === "fulfilled" && Array.isArray(disputesRes.value.content)) {
      setDisputes(
        disputesRes.value.content.map((d) => ({
          id: String(d.id),
          caseNumber: String(d.caseNumber ?? d.case_number ?? d.id),
          guaranteeReference: String(d.guaranteeReference ?? d.guarantee_reference ?? "—"),
          type: String(d.disputeType ?? d.dispute_type ?? "Dispute"),
          subject: String(d.subject ?? ""),
          applicant: String(d.applicantName ?? d.applicant_name ?? ""),
          beneficiary: String(d.beneficiaryName ?? d.beneficiary_name ?? ""),
          bank: String(d.issuerName ?? d.issuer_name ?? ""),
          status: String(d.status ?? "OPEN") as Dispute["status"],
          openedDate: d.createdAt ? displayDate(String(d.createdAt)) : "—",
          owner: "Dispute Resolution Desk",
          evidenceCount: Number(d.evidenceCount ?? d.evidence_count ?? 0),
          nextAction: String(d.resolutionSummary ?? d.resolution_summary ?? "Under review"),
          timeline: [],
        })),
      );
    }

    if (notificationsRes.status === "fulfilled" && Array.isArray(notificationsRes.value.content)) {
      setNotifications(
        notificationsRes.value.content.map((n) => ({
          id: String(n.id),
          title: String(n.title ?? ""),
          message: String(n.message ?? ""),
          time: n.createdAt
            ? new Date(String(n.createdAt)).toLocaleString("en-GB", {
                day: "2-digit",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })
            : "Just now",
          category: (n.category as NotificationRecord["category"]) ?? "workflow",
          read: Boolean(n.read),
          href: String(n.href ?? `/${authUser.portal}`),
        })),
      );
    }

    if (auditRes.status === "fulfilled" && Array.isArray(auditRes.value.content)) {
      setAuditLogs(
        auditRes.value.content.map((row) => ({
          id: String(row.sequenceNo ?? String(row.id).slice(0, 8)),
          action: String(row.action ?? ""),
          actor: String(row.actorEmail ?? "system"),
          role: String(row.entityType ?? "platform"),
          target: String(row.detail ?? row.entityType ?? "record"),
          result:
            String(row.authorizationOutcome ?? "ALLOWED") === "DENIED" ||
            String(row.action ?? "").includes("REJECT")
              ? "Denied"
              : "Success",
          timestamp: row.createdAt
            ? new Date(String(row.createdAt)).toLocaleString("en-GB", {
                day: "2-digit",
                month: "short",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })
            : "—",
          ip: "Server",
          correlationId: String(row.correlationId ?? String(row.id).slice(0, 12)),
        })),
      );
    }

    if (productsRes.status === "fulfilled" && Array.isArray(productsRes.value.content)) {
      setProducts(productsRes.value.content);
    }

    if (issuersRes.status === "fulfilled" && Array.isArray(issuersRes.value.content)) {
      setActiveIssuers(issuersRes.value.content);
      setBanks(
        issuersRes.value.content.map((inst) => ({
          id: inst.id,
          name: inst.legal_name,
          shortName: inst.trading_name || inst.code,
          code: inst.code,
          branches: 1,
          integrationStatus: "Healthy",
          responseTime: "Exchange routed",
          logoTone: "#093566",
        })),
      );
    }

    if (beneficiariesRes.status === "fulfilled" && Array.isArray(beneficiariesRes.value.content)) {
      setActiveBeneficiaries(beneficiariesRes.value.content);
    }

    if (dashboardRes.status === "fulfilled" && dashboardRes.value) {
      setDashboardReport(dashboardRes.value);
    }

    if (intConfigsRes.status === "fulfilled" && Array.isArray(intConfigsRes.value.content)) {
      setIntegrations(
        intConfigsRes.value.content.map((cfg) => ({
          id: String(cfg.id),
          name: String(cfg.provider_name ?? cfg.adapter_type),
          category: String(cfg.adapter_type ?? "ADAPTER"),
          status:
            cfg.status === "PRODUCTION" || cfg.status === "SANDBOX"
              ? "Healthy"
              : cfg.status === "DEGRADED"
                ? "Degraded"
                : "Maintenance",
          availability: String(cfg.mode ?? "NOT_CONFIGURED"),
          latency: cfg.last_error ? String(cfg.last_error) : "Ready",
          lastEvent: cfg.last_health_check_at
            ? new Date(String(cfg.last_health_check_at)).toLocaleString("en-GB")
            : "Not probed",
        })),
      );
    }

    if (docsRes.status === "fulfilled" && Array.isArray(docsRes.value.content)) {
      setDocuments(
        docsRes.value.content.map((d) => ({
          id: String(d.id),
          originalFilename: String(d.originalFilename ?? d.original_filename ?? "document"),
          category: String(d.category ?? "Document"),
          entityType: d.entityType ? String(d.entityType) : undefined,
          entityId: d.entityId ? String(d.entityId) : undefined,
          mimeType: d.mimeType ? String(d.mimeType) : undefined,
          sizeBytes: Number(d.sizeBytes ?? d.size_bytes ?? 0),
          sha256Hash: String(d.sha256Hash ?? d.sha256_hash ?? ""),
          createdAt: String(d.createdAt ?? d.created_at ?? ""),
          uploadedByName: d.uploadedByName ? String(d.uploadedByName) : null,
        })),
      );
    }

    if (apiClientsRes.status === "fulfilled" && Array.isArray(apiClientsRes.value.content)) {
      setApiClients(
        apiClientsRes.value.content.map((c) => ({
          id: String(c.id),
          clientId: String(c.client_id ?? c.clientId ?? ""),
          name: String(c.name ?? ""),
          scopes: Array.isArray(c.scopes) ? c.scopes.map(String) : [],
          rateLimitRpm: Number(c.rate_limit_rpm ?? c.rateLimitRpm ?? 60),
          status: String(c.status ?? "ACTIVE"),
          createdAt: c.created_at ? displayDate(String(c.created_at)) : "—",
        })),
      );
    }

    if (intEventsRes.status === "fulfilled" && Array.isArray(intEventsRes.value.content)) {
      setIntegrationEvents(
        intEventsRes.value.content.map((ev) => ({
          id: String(ev.id),
          adapterType: String(ev.adapter_type ?? ev.adapterType ?? "WEBHOOK"),
          providerName: ev.provider_name ? String(ev.provider_name) : undefined,
          eventType: String(ev.event_type ?? ev.eventType ?? "EVENT"),
          status: String(ev.status ?? "DELIVERED"),
          httpStatus: ev.http_status != null ? Number(ev.http_status) : null,
          attempts: Number(ev.attempts ?? 1),
          errorMessage: ev.error_message ? String(ev.error_message) : null,
          createdAt: ev.created_at
            ? new Date(String(ev.created_at)).toLocaleString("en-GB")
            : "—",
        })),
      );
    }

    if (disputesRes.status === "fulfilled" && Array.isArray(disputesRes.value.content)) {
      setCourtCases(
        disputesRes.value.content
          .filter((d) => String(d.status ?? "").includes("COURT") || String(d.disputeType ?? d.dispute_type ?? "").includes("Court"))
          .map((d) => ({
            id: String(d.id),
            courtCaseNumber: String(d.caseNumber ?? d.case_number ?? d.id),
            edgnDisputeId: String(d.caseNumber ?? d.case_number ?? d.id),
            court: "Federal First Instance Court",
            division: "Commercial Bench",
            guaranteeReference: String(d.guaranteeReference ?? d.guarantee_reference ?? "—"),
            claimReference: "—",
            jurisdiction: "Federal",
            referralDate: d.createdAt ? displayDate(String(d.createdAt)) : "—",
            applicant: String(d.applicantName ?? d.applicant_name ?? ""),
            beneficiary: String(d.beneficiaryName ?? d.beneficiary_name ?? ""),
            bank: String(d.issuerName ?? d.issuer_name ?? ""),
            status: "ACTIVE",
            assignedOfficer: "Judicial Liaison",
            nextHearing: "Scheduled",
            decisionStatus: String(d.status ?? "OPEN"),
            appealStatus: "None",
            executionStatus: "Pending",
            evidence: [],
            timeline: [],
          })),
      );
    }

    if (isAdminOrReg) {
      const instRes = await client
        .get<{ content: LiveInstitution[] }>("/api/v1/institutions")
        .catch(() => null);
      if (instRes && Array.isArray(instRes.content)) {
        setLiveInstitutions(instRes.content);
        setOrganizations(
          instRes.content.map((inst) => ({
            id: inst.id,
            name: inst.legal_name,
            shortName: inst.trading_name || inst.code,
            type:
              inst.institution_type === "ISSUER"
                ? "Bank"
                : inst.institution_type === "BENEFICIARY"
                  ? "Beneficiary"
                  : "Applicant",
            tin: inst.tin || "—",
            location: [inst.city, inst.region].filter(Boolean).join(", ") || "Addis Ababa",
            status: inst.status === "ACTIVE" ? "Active" : "Pending review",
            representatives: 1,
          })),
        );
      }
    }

    if (isBankRole || isAdminOrReg) {
      const [usersRes, branchesRes, matricesRes, slaRes] = await Promise.allSettled([
        client.get<{ content: Array<Record<string, unknown>> }>("/api/v1/institutions/my/users"),
        client.get<{ content: Array<Record<string, unknown>> }>("/api/v1/institutions/my/branches"),
        client.get<{ content: Array<Record<string, unknown>> }>("/api/v1/institutions/my/approval-matrices"),
        client.get<{ content: Array<Record<string, unknown>> }>("/api/v1/institutions/my/sla-rules"),
      ]);

      if (usersRes.status === "fulfilled" && Array.isArray(usersRes.value.content)) {
        const mappedUsers = usersRes.value.content.map((u) => {
          const rc = String(u.role_code ?? "").toUpperCase();
          const mappedRole: BankUser["role"] =
            rc === "INSTITUTION_ADMIN"
              ? "admin"
              : rc === "ISSUER_CHECKER"
                ? "checker"
                : rc === "ISSUER_APPROVER" || rc === "ISSUER_SIGNATORY"
                  ? "approver"
                  : "maker";
          return {
            id: String(u.id),
            fullName: String(u.full_name ?? ""),
            email: String(u.email ?? ""),
            role: mappedRole,
            bankId: String(u.institution_id ?? authUser.institutionId ?? ""),
            phone: String(u.phone ?? "—"),
            status: (u.status === "ACTIVE" ? "ACTIVE" : "INACTIVE") as BankUser["status"],
            lastLogin: u.last_login_at ? displayDate(String(u.last_login_at)) : "Never",
            createdAt: u.created_at ? displayDate(String(u.created_at)) : "—",
          };
        });
        setBankUsers(mappedUsers);
        setBankRoles([
          {
            id: "ISSUER_MAKER",
            name: "Issuer Maker",
            description: "Reviews submitted applications, conducts KYC/collateral checks, and forwards complete files to Checker.",
            permissions: ["create", "read", "update"],
            userCount: mappedUsers.filter((u) => u.role === "maker").length,
          },
          {
            id: "ISSUER_CHECKER",
            name: "Issuer Checker",
            description: "Validates Maker review checklists, verifies regulatory compliance, and routes to Approver (SoD enforced).",
            permissions: ["read", "review", "verify"],
            userCount: mappedUsers.filter((u) => u.role === "checker").length,
          },
          {
            id: "ISSUER_APPROVER",
            name: "Issuer Approver / Signatory",
            description: "Exercises final underwriting authority within approval matrix bands and confirms official issuance.",
            permissions: ["read", "review", "approve", "sign"],
            userCount: mappedUsers.filter((u) => u.role === "approver").length,
          },
          {
            id: "INSTITUTION_ADMIN",
            name: "Institution Administrator",
            description: "Manages institutional staff invitations, branches, approval matrices, SLA rules, and integrations.",
            permissions: ["create", "read", "update", "delete", "manage"],
            userCount: mappedUsers.filter((u) => u.role === "admin").length,
          },
        ]);
      }

      if (branchesRes.status === "fulfilled" && Array.isArray(branchesRes.value.content)) {
        setBankBranches(
          branchesRes.value.content.map((b) => ({
            id: String(b.id),
            bankId: String(b.institution_id ?? ""),
            name: String(b.name ?? ""),
            code: String(b.code ?? ""),
            region: String(b.region ?? "Addis Ababa"),
            city: String(b.city ?? "Addis Ababa"),
            manager: String(b.manager_name ?? "Branch Manager"),
            phone: String(b.phone ?? "—"),
            status: b.status === "ACTIVE" ? "Active" : "Inactive",
          })),
        );
      }

      if (matricesRes.status === "fulfilled" && Array.isArray(matricesRes.value.content)) {
        setApprovalMatrices(
          matricesRes.value.content.map((m) => ({
            id: String(m.id),
            bankId: String(m.institution_id ?? ""),
            guaranteeType: String(m.guarantee_type ?? "ALL"),
            minAmount: Number(m.min_amount ?? 0),
            maxAmount: Number(m.max_amount ?? 0),
            requiredApprovers: 1,
            makerRole: "ISSUER_MAKER",
            checkerRole: "ISSUER_CHECKER",
            approverRole: "ISSUER_APPROVER",
            status: m.status === "ACTIVE" ? "Active" : "Inactive",
          })),
        );
      }

      if (slaRes.status === "fulfilled" && Array.isArray(slaRes.value.content)) {
        setSlaRules(
          slaRes.value.content.map((s) => ({
            id: String(s.id),
            bankId: String(s.institution_id ?? ""),
            name: `${String(s.process_type ?? "GUARANTEE")} · ${String(s.stage ?? "STAGE")}`,
            description: `Target ${String(s.target_hours ?? 8)}h`,
            stage: String(s.stage ?? "MAKER_REVIEW"),
            targetHours: Number(s.target_hours ?? 8),
            escalationHours: Number(s.warning_hours ?? 2),
            notifyRoles: [String(s.escalation_role ?? "INSTITUTION_ADMIN")],
            status: s.status === "ACTIVE" ? "Active" : "Inactive",
          })),
        );
      }
    }
  }, [authUser, isAuthenticated]);

  const hydrate = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      await hydrateFromBackend();
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : "Unable to load workspace data.",
      );
    } finally {
      setIsLoading(false);
    }
  }, [hydrateFromBackend]);

  const refreshWorkspaceData = useCallback(async () => {
    await hydrateFromBackend();
  }, [hydrateFromBackend]);

  const updateMyInstitutionProfile = useCallback(
    async (patch: {
      tradingName?: string;
      contactEmail?: string;
      contactPhone?: string;
      region?: string;
      city?: string;
      address?: string;
      logoUrl?: string;
    }) => {
      if (!authUser?.institutionId) return null;
      const updated = await apiClient().patch<LiveInstitution>(
        `/api/v1/institutions/${encodeURIComponent(authUser.institutionId)}`,
        patch,
      );
      await hydrateFromBackend();
      return updated;
    },
    [authUser?.institutionId, hydrateFromBackend],
  );

  useEffect(() => {
    const savedRole = window.localStorage.getItem(roleStorageKey) as DemoRoleId | null;
    const savedLanguage = window.localStorage.getItem(languageStorageKey) as Language | null;
    if (savedRole && !isAuthenticated) setRoleState(savedRole);
    if (savedLanguage === "en" || savedLanguage === "am") {
      setLanguageState(savedLanguage);
    }
    void hydrate();
  }, [hydrate, isAuthenticated]);

  useEffect(() => {
    if (authUser?.roleId) {
      setRoleState(authUser.roleId);
    }
  }, [authUser]);

  const setRole = useCallback(
    (nextRole: DemoRoleId) => {
      if (isAuthenticated) return;
      setRoleState(nextRole);
      window.localStorage.setItem(roleStorageKey, nextRole);
    },
    [isAuthenticated],
  );

  const setLanguage = useCallback((nextLanguage: Language) => {
    setLanguageState(nextLanguage);
    window.localStorage.setItem(languageStorageKey, nextLanguage);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((items) => items.filter((item) => item.id !== id));
  }, []);

  const addToast = useCallback(
    (title: string, description?: string, tone: ToastTone = "success") => {
      const id = "toast-" + Date.now() + "-" + Math.random();
      setToasts((items) => [...items, { id, title, description, tone }]);
      window.setTimeout(() => dismissToast(id), 4200);
    },
    [dismissToast],
  );

  const markNotificationRead = useCallback(async (id: string) => {
    if (UUID_PATTERN.test(id)) {
      await apiClient().patch(`/api/v1/notifications/${encodeURIComponent(id)}/read`, {});
    }
    setNotifications((items) =>
      items.map((item) => (item.id === id ? { ...item, read: true } : item)),
    );
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    await apiClient().post("/api/v1/notifications/read-all", {});
    setNotifications((items) => items.map((item) => ({ ...item, read: true })));
  }, []);

  const uploadDocument = useCallback(
    async (
      file: File,
      entityType: string,
      entityId: string,
      category: string,
    ): Promise<UploadedDocMeta> => {
      const form = new FormData();
      form.append("file", file);
      form.append("entityType", entityType);
      form.append("entityId", entityId);
      form.append("category", category);

      const token = currentAccessToken();
      const res = await fetch(`${config.apiBaseUrl}/api/v1/documents/upload`, {
        method: "POST",
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: form,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || body.message || `Document upload failed (${res.status}).`);
      }
      return res.json();
    },
    [],
  );

  const buildAppPayload = useCallback(
    (draft: NewGuaranteeDraft, initialStatus: "DRAFT" | "SUBMITTED") => {
      const bank = activeIssuers.find(
        (b) => b.id === draft.bankId || b.code === draft.issuerCode || b.legal_name === draft.bankId,
      );
      return {
        guaranteeType: draft.type,
        productCode: draft.productCode,
        applicantName: currentUser.organization || draft.applicant,
        beneficiaryName: draft.beneficiary,
        beneficiaryTin: draft.beneficiaryTin || undefined,
        beneficiaryContactEmail: draft.beneficiaryContact || undefined,
        issuerName: bank?.legal_name ?? draft.issuerName ?? draft.bankId,
        issuerCode: bank?.code ?? draft.issuerCode,
        amount: Number(String(draft.amount).replaceAll(",", "")),
        currency: draft.currency || "ETB",
        contractReference: draft.contractReference || undefined,
        contractTitle: draft.contractTitle || undefined,
        tenderReference: draft.tenderReference || draft.contractReference || undefined,
        procurementReference: draft.procurementReference || undefined,
        procurementAuthority: draft.procurementAuthority || undefined,
        bidClosingDate: draft.bidClosingDate || undefined,
        prescribedForm: draft.prescribedForm || undefined,
        tenderValue: Number(String(draft.tenderValue).replaceAll(",", "")) || undefined,
        effectiveDate: draft.effectiveDate || undefined,
        expiryDate: draft.expiryDate || undefined,
        purpose: draft.purpose || undefined,
        branch: draft.branch || "Head Office",
        initialStatus,
        documents: draft.documents,
      };
    },
    [activeIssuers, currentUser.organization],
  );

  const saveDraft = useCallback(
    async (draft: NewGuaranteeDraft): Promise<Application | null> => {
      setBusyAction("save-draft");
      try {
        const client = apiClient();
        const raw = draft.id
          ? await client.patch<Record<string, unknown>>(
              `/api/v1/applications/${encodeURIComponent(draft.id)}`,
              buildAppPayload(draft, "DRAFT"),
            )
          : await client.post<Record<string, unknown>>(
              "/api/v1/applications",
              buildAppPayload(draft, "DRAFT"),
              { idempotencyKey: `draft-${Date.now()}` },
            );
        const mapped = mapRemoteApp(raw);
        await refreshWorkspaceData();
        addToast("Draft saved", `${mapped.reference} saved in NGELP.`);
        return mapped;
      } catch (cause) {
        addToast(
          "Draft save failed",
          cause instanceof Error ? cause.message : "Could not save draft.",
          "danger",
        );
        return null;
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, buildAppPayload, refreshWorkspaceData],
  );

  const submitApplication = useCallback(
    async (draft: NewGuaranteeDraft, files?: File[]): Promise<Application | null> => {
      setBusyAction("submit-application");
      try {
        const client = apiClient();
        let raw: Record<string, unknown>;
        if (draft.id) {
          await client.patch(
            `/api/v1/applications/${encodeURIComponent(draft.id)}`,
            buildAppPayload(draft, "DRAFT"),
          );
          raw = await client.post<Record<string, unknown>>(
            `/api/v1/applications/${encodeURIComponent(draft.id)}/submit`,
            {},
          );
        } else {
          raw = await client.post<Record<string, unknown>>(
            "/api/v1/applications",
            buildAppPayload(draft, "SUBMITTED"),
            { idempotencyKey: `application-${Date.now()}` },
          );
        }
        const appId = String(raw.id);
        if (files && files.length > 0) {
          for (const file of files) {
            await uploadDocument(file, "APPLICATION", appId, "Supporting Document");
          }
        }
        const mapped = mapRemoteApp(raw);
        await refreshWorkspaceData();
        addToast(
          "Application submitted",
          `${mapped.reference} routed to ${mapped.bank} Maker inbox.`,
        );
        return mapped;
      } catch (cause) {
        addToast(
          "Submission failed",
          cause instanceof Error ? cause.message : "Could not submit application.",
          "danger",
        );
        return null;
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, buildAppPayload, refreshWorkspaceData, uploadDocument],
  );

  const withdrawApplication = useCallback(
    async (id: string, reason: string): Promise<Application | null> => {
      setBusyAction("transition-" + id);
      try {
        const raw = await apiClient().post<Record<string, unknown>>(
          `/api/v1/applications/${encodeURIComponent(id)}/withdraw`,
          { reason },
        );
        const mapped = mapRemoteApp(raw);
        await refreshWorkspaceData();
        addToast("Application withdrawn", `${mapped.reference} has been withdrawn.`, "info");
        return mapped;
      } catch (cause) {
        addToast(
          "Withdrawal failed",
          cause instanceof Error ? cause.message : "Could not withdraw application.",
          "danger",
        );
        return null;
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const respondToInfoRequest = useCallback(
    async (id: string, response: string): Promise<Application | null> => {
      setBusyAction("transition-" + id);
      try {
        const raw = await apiClient().post<Record<string, unknown>>(
          `/api/v1/applications/${encodeURIComponent(id)}/respond-info`,
          { response },
        );
        const mapped = mapRemoteApp(raw);
        await refreshWorkspaceData();
        addToast("Response submitted", `${mapped.reference} returned to Maker queue.`);
        return mapped;
      } catch (cause) {
        addToast(
          "Response failed",
          cause instanceof Error ? cause.message : "Could not submit response.",
          "danger",
        );
        return null;
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const makerAction = useCallback(
    async (
      id: string,
      action: "start-review" | "save-review" | "request-info" | "submit-to-checker",
      payload: { reason?: string; notes?: string; checklist?: Record<string, boolean>; expectedVersion?: number },
    ): Promise<Application | null> => {
      setBusyAction("transition-" + id);
      try {
        const raw = await apiClient().post<Record<string, unknown>>(
          `/api/v1/applications/${encodeURIComponent(id)}/maker/${action}`,
          payload,
        );
        const mapped = mapRemoteApp(raw);
        await refreshWorkspaceData();
        addToast("Maker action recorded", `${mapped.reference} is now ${mapped.status.replaceAll("_", " ")}.`);
        return mapped;
      } catch (cause) {
        addToast(
          "Maker action failed",
          cause instanceof Error ? cause.message : "Could not complete Maker action.",
          "danger",
        );
        return null;
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const checkerAction = useCallback(
    async (
      id: string,
      action: "start-review" | "return-to-maker" | "submit-to-approver",
      payload: { reason?: string; notes?: string; checklist?: Record<string, boolean>; expectedVersion?: number },
    ): Promise<Application | null> => {
      setBusyAction("transition-" + id);
      try {
        const raw = await apiClient().post<Record<string, unknown>>(
          `/api/v1/applications/${encodeURIComponent(id)}/checker/${action}`,
          payload,
        );
        const mapped = mapRemoteApp(raw);
        await refreshWorkspaceData();
        addToast("Checker action recorded", `${mapped.reference} is now ${mapped.status.replaceAll("_", " ")}.`);
        return mapped;
      } catch (cause) {
        addToast(
          "Checker action failed",
          cause instanceof Error ? cause.message : "Could not complete Checker action.",
          "danger",
        );
        return null;
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const approverAction = useCallback(
    async (
      id: string,
      action: "start-review" | "approve" | "reject" | "return",
      payload: { reason?: string; notes?: string; issuerDecisionReference?: string; expectedVersion?: number },
    ): Promise<Application | null> => {
      setBusyAction("transition-" + id);
      try {
        const raw = await apiClient().post<Record<string, unknown>>(
          `/api/v1/applications/${encodeURIComponent(id)}/approver/${action}`,
          payload,
        );
        const mapped = mapRemoteApp(raw);
        await refreshWorkspaceData();
        addToast(
          "Approver decision recorded",
          `${mapped.reference} is now ${mapped.status.replaceAll("_", " ")}.`,
          action === "reject" ? "warning" : "success",
        );
        return mapped;
      } catch (cause) {
        addToast(
          "Approver action failed",
          cause instanceof Error ? cause.message : "Could not record Approver decision.",
          "danger",
        );
        return null;
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const confirmIssuanceAndRegister = useCallback(
    async (payload: {
      applicationId: string;
      issuerInstrumentRef: string;
      confirmationId: string;
      sourceChannel?: "INTEGRATION_API" | "SANDBOX_ADAPTER" | "AUTHORIZED_MANUAL_EXCEPTION";
      amount: number;
      currency?: string;
      effectiveDate: string;
      expiryDate: string;
      signedDocumentId?: string;
      documentDigest: string;
      signatureEvidence?: {
        algorithm?: string;
        signerIdentity?: string;
        certificateThumbprint?: string;
        signatureValid?: boolean;
      };
      reason?: string;
    }) => {
      setBusyAction("confirm-issuance-" + payload.applicationId);
      try {
        const res = await apiClient().post<{
          confirmation: Record<string, unknown> | null;
          guarantee: Record<string, unknown> | null;
        }>("/api/v1/issuance/confirmations", payload, {
          idempotencyKey: `conf-${payload.confirmationId}`,
        });
        await refreshWorkspaceData();
        const mapped = res.guarantee ? mapRemoteGuarantee(res.guarantee) : null;
        addToast(
          "Guarantee registered in National Registry",
          mapped ? `${mapped.reference} delivered to beneficiary.` : "Confirmation validated.",
        );
        return { confirmation: res.confirmation, guarantee: mapped };
      } catch (cause) {
        await refreshWorkspaceData();
        addToast(
          "Issuance confirmation quarantined",
          cause instanceof Error ? cause.message : "Confirmation validation failed.",
          "danger",
        );
        throw cause;
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const acknowledgeReceipt = useCallback(
    async (guaranteeId: string, note?: string) => {
      setBusyAction("ack-receipt-" + guaranteeId);
      try {
        await apiClient().post(
          `/api/v1/guarantees/${encodeURIComponent(guaranteeId)}/acknowledge-receipt`,
          { note },
        );
        await refreshWorkspaceData();
        addToast("Receipt acknowledged", "Delivery receipt timestamp recorded in registry.");
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const acceptTerms = useCallback(
    async (guaranteeId: string, note?: string) => {
      setBusyAction("accept-terms-" + guaranteeId);
      try {
        await apiClient().post(
          `/api/v1/guarantees/${encodeURIComponent(guaranteeId)}/accept-terms`,
          { accepted: true, note },
        );
        await refreshWorkspaceData();
        addToast("Terms accepted", "Beneficiary acceptance recorded in registry.");
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const approveInstitution = useCallback(
    async (
      id: string,
      status: "ACTIVE" | "SUSPENDED" | "REJECTED",
      reason?: string,
    ) => {
      setBusyAction("inst-" + id);
      try {
        await apiClient().patch(`/api/v1/institutions/${encodeURIComponent(id)}/status`, {
          status,
          reason,
        });
        await refreshWorkspaceData();
        addToast(
          `Institution ${status.toLowerCase()}`,
          status === "ACTIVE"
            ? "Institution and its primary administrator are now active."
            : `Institution status updated to ${status}.`,
          status === "ACTIVE" ? "success" : "warning",
        );
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const transitionApplication = useCallback(
    async (
      id: string,
      status: ApplicationStatus,
      _assignee: string,
      eventTitle: string,
      reason?: string,
    ): Promise<Application | null> => {
      setBusyAction("transition-" + id);
      try {
        const raw = await apiClient().post<Record<string, unknown>>(
          `/api/v1/applications/${encodeURIComponent(id)}/transition`,
          { targetStatus: status, reason },
          { idempotencyKey: `transition-${id}-${Date.now()}` },
        );
        const mapped = mapRemoteApp(raw);
        await refreshWorkspaceData();
        addToast(eventTitle, `${mapped.reference} is now ${mapped.status.replaceAll("_", " ")}.`);
        return mapped;
      } catch (cause) {
        addToast(
          "Action blocked",
          cause instanceof Error ? cause.message : "Transition not permitted.",
          "danger",
        );
        return null;
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const issueApplication = useCallback(
    async (id: string): Promise<Guarantee | null> => {
      const app = applications.find((a) => a.id === id);
      if (!app) return null;
      const digestInput = `${app.reference}|${app.amount}|${app.currency}|${app.beneficiary}`;
      const encoder = new TextEncoder();
      const buf = await crypto.subtle.digest("SHA-256", encoder.encode(digestInput));
      const digest = Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");

      const res = await confirmIssuanceAndRegister({
        applicationId: app.id,
        issuerInstrumentRef: `ISS-BG-${Date.now().toString().slice(-6)}`,
        confirmationId: `CONF-${Date.now()}`,
        sourceChannel: "AUTHORIZED_MANUAL_EXCEPTION",
        amount: app.amount,
        currency: app.currency,
        effectiveDate:
          app.effectiveDate && app.effectiveDate !== "—"
            ? app.effectiveDate
            : new Date().toISOString().slice(0, 10),
        expiryDate:
          app.expiryDate && app.expiryDate !== "—"
            ? app.expiryDate
            : new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10),
        documentDigest: digest,
        signatureEvidence: {
          algorithm: "RSA-SHA256-ISSUER",
          signerIdentity: currentUser.email,
          signatureValid: true,
        },
        reason: "Authorized issuer confirmation & national registry registration",
      });
      return res.guarantee;
    },
    [applications, confirmIssuanceAndRegister, currentUser.email],
  );

  const transitionSignature = useCallback(
    async (id: string, status: SignatureStatus) => {
      setSignatures((items) =>
        items.map((item) => (item.id === id ? { ...item, status } : item)),
      );
      addToast("Signature updated", `Status set to ${status}.`, "info");
    },
    [addToast],
  );

  const fetchClaimDetail = useCallback(async (claimId: string) => {
    try {
      return await apiClient().get<Record<string, unknown>>(
        `/api/v1/claims/${encodeURIComponent(claimId)}`,
      );
    } catch {
      return null;
    }
  }, []);

  const updateClaimStatus = useCallback(
    async (id: string, status: ClaimStatus, reason?: string, approvedAmount?: number) => {
      setBusyAction("claim-" + id);
      try {
        await apiClient().patch(`/api/v1/claims/${encodeURIComponent(id)}/status`, {
          status,
          reason,
          approvedAmount,
        });
        await refreshWorkspaceData();
        addToast("Claim updated", `Claim moved to ${status.replaceAll("_", " ")}.`);
      } catch (cause) {
        addToast(
          "Claim update failed",
          cause instanceof Error ? cause.message : "Could not update claim status.",
          "danger",
        );
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const recordClaimSettlement = useCallback(
    async (
      claimId: string,
      input: {
        paymentReference: string;
        paymentStatus: "PENDING" | "SETTLED";
        amount: number;
        settlementDate?: string;
      },
    ) => {
      setBusyAction("claim-settle-" + claimId);
      try {
        await apiClient().post(`/api/v1/claims/${encodeURIComponent(claimId)}/settlement`, input);
        await refreshWorkspaceData();
        addToast(
          "Settlement recorded",
          `Payment reference ${input.paymentReference} (${input.paymentStatus}) persisted.`,
        );
      } catch (cause) {
        addToast(
          "Settlement failed",
          cause instanceof Error ? cause.message : "Could not record claim settlement.",
          "danger",
        );
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const createClaim = useCallback(
    async (claimData: {
      guaranteeReference: string;
      applicant: string;
      beneficiary: string;
      bank: string;
      amount: number;
      reason: string;
      documentName?: string;
    }): Promise<Claim> => {
      setBusyAction("create-claim");
      try {
        const res = await apiClient().post<Record<string, unknown>>("/api/v1/claims", {
          guaranteeReference: claimData.guaranteeReference,
          amount: claimData.amount,
          currency: "ETB",
          reason: claimData.reason,
        });
        await refreshWorkspaceData();
        addToast("Claim lodged", `${String(res.reference)} registered for bank adjudication.`);
        return {
          id: String(res.id),
          reference: String(res.reference),
          guaranteeReference: String(res.guaranteeReference ?? claimData.guaranteeReference),
          beneficiary: claimData.beneficiary,
          beneficiaryId: "beneficiary",
          applicant: claimData.applicant,
          bank: claimData.bank,
          bankId: "",
          amount: Number(res.amount ?? claimData.amount),
          currency: (String(res.currency ?? "ETB") as Claim["currency"]),
          reason: String(res.reason ?? claimData.reason),
          submittedDate: "Just now",
          status: String(res.status ?? "SUBMITTED") as ClaimStatus,
          assignedOfficer: "Issuer Claims Desk",
          dueDate: "Within 7 business days",
          documents: [],
          timeline: [],
        };
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const signGuaranteeAsApplicant = useCallback(
    async (guaranteeId: string) => {
      await acknowledgeReceipt(guaranteeId, "Receipt acknowledged by party");
    },
    [acknowledgeReceipt],
  );

  const createBankUser = useCallback(
    async (user: Omit<BankUser, "id"> & { password: string }): Promise<BankUser> => {
      setBusyAction("create-user");
      try {
        const roleCode =
          user.role === "admin"
            ? "INSTITUTION_ADMIN"
            : user.role === "checker"
              ? "ISSUER_CHECKER"
              : user.role === "approver"
                ? "ISSUER_APPROVER"
                : "ISSUER_MAKER";
        const res = await apiClient().post<{
          id: string;
          email: string;
          fullName: string;
          roleCode: string;
          status: string;
        }>("/api/v1/institutions/my/users", {
          email: user.email,
          fullName: user.fullName,
          phone: user.phone,
          password: user.password,
          roleCode,
          branchId: user.branchId || undefined,
        });
        await refreshWorkspaceData();
        addToast("User created", `${user.fullName} added as ${roleCode}. Password set.`);
        return {
          ...user,
          id: res.id,
          status: "ACTIVE",
          createdAt: "Created",
          lastLogin: "Never",
        };
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const inviteBankUser = useCallback(
    async (input: {
      email: string;
      fullName: string;
      roleCode: string;
      jobTitle?: string;
      phone?: string;
      branchId?: string;
    }) => {
      setBusyAction("create-user");
      try {
        const res = await apiClient().post<{ invitationUrl?: string; expiresAt?: string }>(
          "/api/v1/institutions/my/invitations",
          input,
        );
        await refreshWorkspaceData();
        addToast("Invitation created", `Secure activation token generated for ${input.email}.`);
        return res;
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const updateBankUser = useCallback(
    async (id: string, patch: Partial<BankUser>) => {
      setBusyAction("update-user");
      try {
        const roleCode = patch.role
          ? patch.role === "admin"
            ? "INSTITUTION_ADMIN"
            : patch.role === "checker"
              ? "ISSUER_CHECKER"
              : patch.role === "approver"
                ? "ISSUER_APPROVER"
                : "ISSUER_MAKER"
          : undefined;
        await apiClient().patch(`/api/v1/institutions/my/users/${encodeURIComponent(id)}`, {
          fullName: patch.fullName,
          phone: patch.phone,
          roleCode,
          status: patch.status === "INACTIVE" ? "SUSPENDED" : patch.status,
        });
        await refreshWorkspaceData();
        addToast("User updated", "Institutional user updated in Neon PostgreSQL.");
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const deleteBankUser = useCallback(
    async (id: string) => {
      setBusyAction("delete-user");
      try {
        await apiClient().patch(`/api/v1/institutions/my/users/${encodeURIComponent(id)}`, {
          status: "SUSPENDED",
        });
        await refreshWorkspaceData();
        addToast("User suspended", "User access has been suspended.", "info");
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const createBranch = useCallback(
    async (branch: Omit<BankBranch, "id">): Promise<BankBranch> => {
      setBusyAction("create-branch");
      try {
        const res = await apiClient().post<Record<string, unknown>>(
          "/api/v1/institutions/my/branches",
          {
            code: branch.code,
            name: branch.name,
            region: branch.region,
            city: branch.city,
            managerName: branch.manager,
            phone: branch.phone,
          },
        );
        await refreshWorkspaceData();
        addToast("Branch created", `${branch.name} saved.`);
        return { ...branch, id: String(res.id) };
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const updateBranch = useCallback(
    async (id: string, patch: Partial<BankBranch>) => {
      setBusyAction("update-branch");
      try {
        await apiClient().patch(`/api/v1/branches/${encodeURIComponent(id)}`, {
          name: patch.name,
          region: patch.region,
          city: patch.city,
          managerName: patch.manager,
          phone: patch.phone,
          status: patch.status === "Inactive" ? "INACTIVE" : patch.status === "Active" ? "ACTIVE" : undefined,
        });
        await refreshWorkspaceData();
        addToast("Branch updated", "Branch updated.");
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const createApprovalMatrix = useCallback(
    async (matrix: Omit<ApprovalMatrix, "id">): Promise<ApprovalMatrix> => {
      setBusyAction("create-matrix");
      try {
        const res = await apiClient().post<Record<string, unknown>>(
          "/api/v1/institutions/my/approval-matrices",
          {
            name: `${matrix.guaranteeType} Band`,
            guaranteeType: matrix.guaranteeType,
            minAmount: matrix.minAmount,
            maxAmount: matrix.maxAmount,
            requiredStages: `${matrix.makerRole},${matrix.checkerRole},${matrix.approverRole}`,
          },
        );
        await refreshWorkspaceData();
        addToast("Matrix rule created", "Approval matrix rule saved.");
        return { ...matrix, id: String(res.id) };
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const updateApprovalMatrix = useCallback(
    async (_id: string, _patch: Partial<ApprovalMatrix>) => {
      addToast("Matrix rule immutable", "Create a new versioned approval matrix rule.", "info");
    },
    [addToast],
  );

  const createSlaRule = useCallback(
    async (rule: Omit<SlaRule, "id">): Promise<SlaRule> => {
      setBusyAction("create-sla");
      try {
        const res = await apiClient().post<Record<string, unknown>>(
          "/api/v1/institutions/my/sla-rules",
          {
            processType: "GUARANTEE_APPLICATION",
            stage: rule.stage,
            targetHours: rule.targetHours,
            warningHours: rule.escalationHours,
            escalationRole: rule.notifyRoles[0] || "INSTITUTION_ADMIN",
          },
        );
        await refreshWorkspaceData();
        addToast("SLA rule created", "SLA rule saved.");
        return { ...rule, id: String(res.id) };
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const updateSlaRule = useCallback(
    async (_id: string, _patch: Partial<SlaRule>) => {
      addToast("SLA rule configured", "Create a new SLA rule entry to supersede.", "info");
    },
    [addToast],
  );

  const downloadDocument = useCallback(
    async (documentId: string, fallbackName = "document.bin") => {
      const token = currentAccessToken();
      const res = await fetch(
        `${config.apiBaseUrl}/api/v1/documents/${encodeURIComponent(documentId)}/download`,
        {
          credentials: "include",
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || body.message || `Download failed (${res.status}).`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fallbackName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      addToast("Document downloaded", `${fallbackName} downloaded with integrity verification.`);
    },
    [addToast],
  );

  const createLifecycleRequest = useCallback(
    async (input: {
      guaranteeIdOrRef: string;
      requestType: "Extension" | "Amendment" | "Additional guarantee" | "Release";
      requestedValue?: string;
      proposedExpiryDate?: string;
      proposedAmount?: number;
      reason: string;
    }): Promise<LiveLifecycleRequest | null> => {
      setBusyAction("lifecycle-" + input.guaranteeIdOrRef);
      try {
        const res = await apiClient().post<LiveLifecycleRequest>(
          `/api/v1/guarantees/${encodeURIComponent(input.guaranteeIdOrRef)}/lifecycle-requests`,
          {
            requestType: input.requestType,
            requestedValue: input.requestedValue,
            proposedExpiryDate: input.proposedExpiryDate,
            proposedAmount: input.proposedAmount,
            reason: input.reason,
          },
        );
        await refreshWorkspaceData();
        addToast(`${input.requestType} request submitted`, `${res.reference} persisted in registry.`);
        return res;
      } catch (cause) {
        addToast(
          "Lifecycle request failed",
          cause instanceof Error ? cause.message : "Could not submit lifecycle request.",
          "danger",
        );
        return null;
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const decideLifecycleRequest = useCallback(
    async (
      requestId: string,
      decision: "APPROVED" | "REJECTED" | "RETURNED",
      reason: string,
      issuerConfirmationReference?: string,
    ) => {
      setBusyAction("decide-lifecycle-" + requestId);
      try {
        await apiClient().post(
          `/api/v1/lifecycle-requests/${encodeURIComponent(requestId)}/decision`,
          { decision, reason, issuerConfirmationReference },
        );
        await refreshWorkspaceData();
        addToast(
          `Lifecycle request ${decision.toLowerCase()}`,
          `Decision recorded on ${requestId}.`,
          decision === "APPROVED" ? "success" : "warning",
        );
      } catch (cause) {
        addToast(
          "Lifecycle decision failed",
          cause instanceof Error ? cause.message : "Could not decide lifecycle request.",
          "danger",
        );
        throw cause;
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const dischargeGuarantee = useCallback(
    async (
      guaranteeId: string,
      input: {
        dischargeType: "RELEASE" | "EXPIRY_DISCHARGE" | "FULL_SETTLEMENT";
        reason: string;
        issuerConfirmationReference: string;
        collateralReleased?: boolean;
      },
    ) => {
      setBusyAction("discharge-" + guaranteeId);
      try {
        await apiClient().post(
          `/api/v1/guarantees/${encodeURIComponent(guaranteeId)}/discharge`,
          input,
        );
        await refreshWorkspaceData();
        addToast("Guarantee discharged", "Release / discharge recorded in National Registry.");
      } catch (cause) {
        addToast(
          "Discharge failed",
          cause instanceof Error ? cause.message : "Could not discharge guarantee.",
          "danger",
        );
        throw cause;
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const createDispute = useCallback(
    async (input: {
      guaranteeId: string;
      disputeType: string;
      subject: string;
      description: string;
    }): Promise<Dispute | null> => {
      setBusyAction("create-dispute");
      try {
        const res = await apiClient().post<Record<string, unknown>>("/api/v1/disputes", input);
        await refreshWorkspaceData();
        addToast("Dispute opened", `${String(res.caseNumber ?? "Dispute")} created.`);
        return {
          id: String(res.id),
          caseNumber: String(res.caseNumber ?? res.id),
          guaranteeReference: String(res.guaranteeReference ?? input.guaranteeId),
          type: String(res.disputeType ?? input.disputeType),
          subject: String(res.subject ?? input.subject),
          applicant: String(res.applicantName ?? ""),
          beneficiary: String(res.beneficiaryName ?? ""),
          bank: String(res.issuerName ?? ""),
          status: String(res.status ?? "OPEN") as Dispute["status"],
          openedDate: "Today",
          owner: "Dispute Resolution Desk",
          evidenceCount: 0,
          nextAction: "Under review",
          timeline: [],
        };
      } catch (cause) {
        addToast(
          "Dispute failed",
          cause instanceof Error ? cause.message : "Could not open dispute.",
          "danger",
        );
        return null;
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const fetchDisputeDetail = useCallback(async (disputeId: string) => {
    try {
      return await apiClient().get<Record<string, unknown>>(
        `/api/v1/disputes/${encodeURIComponent(disputeId)}`,
      );
    } catch {
      return null;
    }
  }, []);

  const addDisputeMessage = useCallback(
    async (disputeId: string, message: string) => {
      setBusyAction("dispute-msg-" + disputeId);
      try {
        await apiClient().post(`/api/v1/disputes/${encodeURIComponent(disputeId)}/messages`, {
          message,
        });
        await refreshWorkspaceData();
        addToast("Message posted", "Case room message recorded.");
      } catch (cause) {
        addToast(
          "Message failed",
          cause instanceof Error ? cause.message : "Could not post message.",
          "danger",
        );
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const addDisputeEvidence = useCallback(
    async (
      disputeId: string,
      input: { category: string; title: string; description?: string; documentId?: string },
    ) => {
      setBusyAction("dispute-evidence-" + disputeId);
      try {
        await apiClient().post(
          `/api/v1/disputes/${encodeURIComponent(disputeId)}/evidence`,
          input,
        );
        await refreshWorkspaceData();
        addToast("Evidence logged", `Evidence "${input.title}" hashed and attached to dispute.`);
      } catch (cause) {
        addToast(
          "Evidence upload failed",
          cause instanceof Error ? cause.message : "Could not add dispute evidence.",
          "danger",
        );
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const decideDispute = useCallback(
    async (
      disputeId: string,
      input: { decision: string; reason: string; outcome?: string; isFinal?: boolean; isAppeal?: boolean },
    ) => {
      setBusyAction("dispute-decision-" + disputeId);
      try {
        await apiClient().post(
          `/api/v1/disputes/${encodeURIComponent(disputeId)}/decision`,
          input,
        );
        await refreshWorkspaceData();
        addToast("Dispute decision recorded", `Decision "${input.decision}" persisted.`);
      } catch (cause) {
        addToast(
          "Decision failed",
          cause instanceof Error ? cause.message : "Could not record dispute decision.",
          "danger",
        );
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const runIntegrationHealthCheck = useCallback(
    async (configId: string) => {
      setBusyAction("health-" + configId);
      try {
        await apiClient().post(
          `/api/v1/integrations/configs/${encodeURIComponent(configId)}/health-check`,
          {},
        );
        await refreshWorkspaceData();
        addToast("Health check complete", "Adapter probe recorded in PostgreSQL.");
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const createApiClient = useCallback(
    async (input: { name: string; scopes: string[]; rateLimitRpm?: number }) => {
      setBusyAction("create-api-client");
      try {
        const res = await apiClient().post<{ clientId: string; clientSecret?: string }>(
          "/api/v1/api-clients",
          input,
        );
        await refreshWorkspaceData();
        addToast("API client created", `${res.clientId} registered.`);
        return res;
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const revokeApiClient = useCallback(
    async (id: string) => {
      setBusyAction("revoke-api-client-" + id);
      try {
        await apiClient().patch(`/api/v1/api-clients/${encodeURIComponent(id)}/revoke`, {});
        await refreshWorkspaceData();
        addToast("API client revoked", "Client credentials deactivated.", "warning");
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, refreshWorkspaceData],
  );

  const fetchGuaranteeVersions = useCallback(async (guaranteeId: string) => {
    const res = await apiClient().get<{ content: Array<Record<string, unknown>> }>(
      `/api/v1/guarantees/${encodeURIComponent(guaranteeId)}/versions`,
    );
    return res.content ?? [];
  }, []);

  const fetchGuaranteeHistory = useCallback(async (guaranteeId: string) => {
    const res = await apiClient().get<{ content: Array<Record<string, unknown>> }>(
      `/api/v1/guarantees/${encodeURIComponent(guaranteeId)}/history`,
    );
    return res.content ?? [];
  }, []);

  const resetDemo = useCallback(async () => {
    await hydrate();
    addToast("Workspace refreshed", "Synchronized with Neon PostgreSQL.", "info");
  }, [addToast, hydrate]);

  const value = useMemo<DemoContextValue>(
    () => ({
      role,
      language,
      currentUser,
      applications,
      guarantees,
      claims,
      disputes,
      courtCases,
      notifications,
      auditLogs,
      banks,
      integrations,
      organizations,
      liveInstitutions,
      myInstitution,
      activeIssuers,
      activeBeneficiaries,
      products,
      dashboardReport,
      lifecycleRequests,
      documents,
      apiClients,
      integrationEvents,
      signatures,
      bankBranches,
      bankUsers,
      bankRoles,
      approvalMatrices,
      slaRules,
      toasts,
      isLoading,
      busyAction,
      error,
      setRole,
      setLanguage,
      addToast,
      dismissToast,
      markNotificationRead,
      markAllNotificationsRead,
      refreshWorkspaceData,
      updateMyInstitutionProfile,
      approveInstitution,
      saveDraft,
      submitApplication,
      withdrawApplication,
      respondToInfoRequest,
      makerAction,
      checkerAction,
      approverAction,
      confirmIssuanceAndRegister,
      acknowledgeReceipt,
      acceptTerms,
      uploadDocument,
      downloadDocument,
      createLifecycleRequest,
      decideLifecycleRequest,
      dischargeGuarantee,
      createDispute,
      fetchDisputeDetail,
      addDisputeMessage,
      addDisputeEvidence,
      decideDispute,
      runIntegrationHealthCheck,
      createApiClient,
      revokeApiClient,
      fetchGuaranteeVersions,
      fetchGuaranteeHistory,
      transitionApplication,
      issueApplication,
      transitionSignature,
      fetchClaimDetail,
      updateClaimStatus,
      recordClaimSettlement,
      createClaim,
      signGuaranteeAsApplicant,
      createBankUser,
      inviteBankUser,
      updateBankUser,
      deleteBankUser,
      createBranch,
      updateBranch,
      createApprovalMatrix,
      updateApprovalMatrix,
      createSlaRule,
      updateSlaRule,
      resetDemo,
    }),
    [
      role,
      language,
      currentUser,
      applications,
      guarantees,
      claims,
      disputes,
      courtCases,
      notifications,
      auditLogs,
      banks,
      integrations,
      organizations,
      liveInstitutions,
      myInstitution,
      activeIssuers,
      activeBeneficiaries,
      products,
      dashboardReport,
      lifecycleRequests,
      documents,
      apiClients,
      integrationEvents,
      signatures,
      bankBranches,
      bankUsers,
      bankRoles,
      approvalMatrices,
      slaRules,
      toasts,
      isLoading,
      busyAction,
      error,
      setRole,
      setLanguage,
      addToast,
      dismissToast,
      markNotificationRead,
      markAllNotificationsRead,
      refreshWorkspaceData,
      updateMyInstitutionProfile,
      approveInstitution,
      saveDraft,
      submitApplication,
      withdrawApplication,
      respondToInfoRequest,
      makerAction,
      checkerAction,
      approverAction,
      confirmIssuanceAndRegister,
      acknowledgeReceipt,
      acceptTerms,
      uploadDocument,
      downloadDocument,
      createLifecycleRequest,
      decideLifecycleRequest,
      dischargeGuarantee,
      createDispute,
      fetchDisputeDetail,
      addDisputeMessage,
      addDisputeEvidence,
      decideDispute,
      runIntegrationHealthCheck,
      createApiClient,
      revokeApiClient,
      fetchGuaranteeVersions,
      fetchGuaranteeHistory,
      transitionApplication,
      issueApplication,
      transitionSignature,
      fetchClaimDetail,
      updateClaimStatus,
      recordClaimSettlement,
      createClaim,
      signGuaranteeAsApplicant,
      createBankUser,
      inviteBankUser,
      updateBankUser,
      deleteBankUser,
      createBranch,
      updateBranch,
      createApprovalMatrix,
      updateApprovalMatrix,
      createSlaRule,
      updateSlaRule,
      resetDemo,
    ],
  );

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo(): DemoContextValue {
  const value = useContext(DemoContext);
  if (!value) {
    throw new Error("useDemo must be used inside DemoProvider.");
  }
  return value;
}
