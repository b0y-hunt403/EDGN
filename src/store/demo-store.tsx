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
import { applicationService } from "@/services/application.service";
import { demoService } from "@/services/demo.service";
import { demoUsers } from "@/mocks/users";
import { banks } from "@/mocks/banks";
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
  registration_number: string | null;
  tin: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  country_code: string;
  region: string | null;
  city: string | null;
  created_at: string;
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

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface PersistedWorkflow {
  applications: Application[];
  guarantees: Guarantee[];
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
  lifecycleRequests: LiveLifecycleRequest[];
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
  addToast: (
    title: string,
    description?: string,
    tone?: ToastTone,
  ) => void;
  dismissToast: (id: string) => void;
  markNotificationRead: (id: string) => void;
  refreshWorkspaceData: () => Promise<void>;
  approveInstitution: (
    id: string,
    status: "ACTIVE" | "SUSPENDED" | "REJECTED",
    reason?: string,
  ) => Promise<void>;
  saveDraft: (draft: NewGuaranteeDraft) => Promise<void>;
  submitApplication: (draft: NewGuaranteeDraft) => Promise<Application | null>;
  transitionApplication: (
    id: string,
    status: ApplicationStatus,
    assignee: string,
    eventTitle: string,
  ) => Promise<Application | null>;
  issueApplication: (id: string) => Promise<Guarantee | null>;
  transitionSignature: (id: string, status: SignatureStatus) => Promise<void>;
  updateClaimStatus: (id: string, status: ClaimStatus) => Promise<void>;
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
  createBankUser: (user: Omit<BankUser, "id">) => Promise<BankUser>;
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
const storageKey = "edgn-demo-workflow-v1";
const roleStorageKey = "edgn-demo-role-v1";
const languageStorageKey = "edgn-demo-language-v1";

function addWorkflowEvent(
  application: Application,
  status: ApplicationStatus,
  title: string,
  actor: string,
): Application {
  return {
    ...application,
    status,
    timeline: [
      {
        id: "evt-" + Date.now(),
        title,
        description: "Status updated to " + status.replaceAll("_", " "),
        date: "01 Sep 2026, just now",
        actor,
        tone: status === "REJECTED" ? "danger" : "success",
      },
      ...application.timeline,
    ],
  };
}

function displayDate(date: string): string {
  if (!date.includes("-")) return date;
  const [year, month, day] = date.split("-");
  const monthNames = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  return day + " " + monthNames[Number(month) - 1] + " " + year;
}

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
  const [lifecycleRequests, setLifecycleRequests] = useState<LiveLifecycleRequest[]>([]);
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
        title: authUser.title || demoUsers[role].title,
        organization: authUser.organization || demoUsers[role].organization,
        email: authUser.email,
        location: authUser.location || "Addis Ababa",
        roleId: authUser.roleId,
        portal: authUser.portal,
      };
    }
    return demoUsers[role];
  }, [authUser, role]);

  const hydrateFromBackend = useCallback(
    async (
      baseApps: Application[],
      baseGuarantees: Guarantee[],
      baseClaims: Claim[],
      baseAudit: AuditEvent[],
    ) => {
      if (!isAuthenticated || !authUser) return;
      const client = new ApiClient({
        baseUrl: config.apiBaseUrl,
        getToken: currentAccessToken,
      });

      const [appsRes, guaranteesRes, claimsRes, lifecycleRes] = await Promise.allSettled([
        client.get<{ content: Array<Record<string, unknown>> }>("/api/v1/applications"),
        client.get<{ content: Array<Record<string, unknown>> }>("/api/v1/guarantees"),
        client.get<{ content: Array<Record<string, unknown>> }>("/api/v1/claims"),
        client.get<{ content: LiveLifecycleRequest[] }>("/api/v1/lifecycle-requests"),
      ]);

      if (appsRes.status === "fulfilled" && Array.isArray(appsRes.value.content)) {
        const remoteApps: Application[] = appsRes.value.content.map((row) => ({
          id: String(row.id),
          reference: String(row.reference),
          applicant: String(row.applicantName ?? ""),
          beneficiary: String(row.beneficiaryName ?? ""),
          bank: String(row.issuerName ?? "Development Bank of Example"),
          bankId: "bank-cbe",
          type: String(row.guaranteeType ?? "Performance Guarantee"),
          amount: Number(row.amount ?? 0),
          currency: "ETB",
          contractReference: String(row.contractReference ?? "—"),
          contractTitle: String(row.contractTitle ?? row.guaranteeType ?? "Contract Guarantee"),
          tenderValue: Number(row.tenderValue ?? 0),
          effectiveDate: row.effectiveDate ? String(row.effectiveDate).slice(0, 10) : "—",
          expiryDate: row.expiryDate ? String(row.expiryDate).slice(0, 10) : "—",
          status: String(row.status ?? "SUBMITTED") as ApplicationStatus,
          priority: Number(row.amount ?? 0) >= 5_000_000 ? "High" : "Normal",
          sla: row.status === "ISSUED" ? "Completed" : "08h 00m remaining",
          assignee: String(row.issuerName ?? "Issuer Queue"),
          submittedAt: row.submittedAt
            ? new Date(String(row.submittedAt)).toLocaleDateString("en-GB", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              })
            : "Recently",
          kycStatus: "Verified",
          collateralStatus: row.status === "APPROVED" || row.status === "ISSUED" ? "Reserved" : "Pending",
          exposure: Number(row.amount ?? 0),
          riskLevel: "Low",
          riskObservations: row.decisionNote
            ? [String(row.decisionNote)]
            : ["Submitted through authenticated NGELP exchange workflow."],
          documents: baseApps[0]?.documents ?? [],
          timeline: [
            {
              id: `evt-${row.id}`,
              title: `Application ${String(row.status ?? "SUBMITTED").replaceAll("_", " ").toLowerCase()}`,
              description: row.decisionNote
                ? String(row.decisionNote)
                : `Recorded in NGELP registry for ${String(row.issuerName ?? "issuer")}.`,
              date: row.submittedAt
                ? new Date(String(row.submittedAt)).toLocaleString("en-GB", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : "Recently",
              actor: String(row.applicantName ?? "Applicant"),
              tone: row.status === "REJECTED" ? "danger" : "success",
            },
          ],
        }));
        const remoteRefs = new Set(remoteApps.map((a) => a.reference));
        setApplications([...remoteApps, ...baseApps.filter((a) => !remoteRefs.has(a.reference))]);
      }

      if (guaranteesRes.status === "fulfilled" && Array.isArray(guaranteesRes.value.content)) {
        const remoteGuarantees: Guarantee[] = guaranteesRes.value.content.map((row) => ({
          id: String(row.id),
          reference: String(row.reference),
          verificationReference: String(row.verificationReference ?? row.reference),
          bankGuaranteeNumber: String(row.reference),
          applicant: String(row.applicantName ?? ""),
          beneficiary: String(row.beneficiaryName ?? ""),
          bank: String(row.issuerName ?? ""),
          branch: String(row.branch ?? "Head Office"),
          type: String(row.guaranteeType ?? "Performance Guarantee"),
          amount: Number(row.amount ?? 0),
          currency: "ETB",
          issueDate: row.issueDate ? displayDate(String(row.issueDate).slice(0, 10)) : "—",
          expiryDate: row.expiryDate ? displayDate(String(row.expiryDate).slice(0, 10)) : "—",
          contractReference: String(row.contractReference ?? "—"),
          contractTitle: String(row.contractTitle ?? row.guaranteeType ?? "Guarantee Instrument"),
          status: String(row.status ?? "ACTIVE") as GuaranteeStatus,
          version: Number(row.version ?? 1),
          publicVisibleAmount: Boolean(row.publicVisibleAmount ?? true),
          signatureStatus: (row.signatureStatus as SignatureStatus) ?? "SIGNED",
          documents: baseGuarantees[0]?.documents ?? [],
          versions: [
            {
              version: Number(row.version ?? 1),
              kind: "Original",
              effectiveDate: row.issueDate ? displayDate(String(row.issueDate).slice(0, 10)) : "—",
              reason: "Original issuance",
              signedBy: String(row.issuerName ?? "Authorized Signatory"),
              hash: "sha256…verified",
            },
          ],
          timeline: baseGuarantees[0]?.timeline ?? [],
        }));
        const remoteRefs = new Set(remoteGuarantees.map((g) => g.reference));
        setGuarantees([
          ...remoteGuarantees,
          ...baseGuarantees.filter((g) => !remoteRefs.has(g.reference)),
        ]);
      }

      if (claimsRes.status === "fulfilled" && Array.isArray(claimsRes.value.content)) {
        const remoteClaims: Claim[] = claimsRes.value.content.map((row) => ({
          id: String(row.id),
          reference: String(row.reference),
          guaranteeReference: String(row.guaranteeReference ?? ""),
          beneficiary: String(row.beneficiaryName ?? row.claimantName ?? ""),
          beneficiaryId: "org-beneficiary",
          applicant: String(row.applicantName ?? "Applicant Organization"),
          bank: String(row.issuerName ?? "Issuing Bank"),
          bankId: "bank-cbe",
          amount: Number(row.amount ?? 0),
          currency: "ETB",
          reason: String(row.reason ?? ""),
          submittedDate: row.submittedAt
            ? new Date(String(row.submittedAt)).toLocaleDateString("en-GB", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              })
            : "Recently",
          status: String(row.status ?? "SUBMITTED") as ClaimStatus,
          assignedOfficer: "Guarantee Claims Desk",
          dueDate: "Within 7 business days",
          documents: baseClaims[0]?.documents ?? [],
          timeline: baseClaims[0]?.timeline ?? [],
        }));
        const remoteRefs = new Set(remoteClaims.map((c) => c.reference));
        setClaims([...remoteClaims, ...baseClaims.filter((c) => !remoteRefs.has(c.reference))]);
      }

      if (lifecycleRes.status === "fulfilled" && Array.isArray(lifecycleRes.value.content)) {
        setLifecycleRequests(lifecycleRes.value.content);
      }

      if (authUser.roleId === "super-admin" || authUser.roleId === "regulator") {
        const [instRes, auditRes] = await Promise.allSettled([
          client.get<{ content: LiveInstitution[] }>("/api/v1/institutions"),
          client.get<{
            content: Array<{
              id: string;
              actorEmail: string;
              action: string;
              entityType: string;
              detail: string;
              createdAt: string;
            }>;
          }>("/api/v1/audit/events"),
        ]);

        if (instRes.status === "fulfilled" && Array.isArray(instRes.value.content)) {
          setLiveInstitutions(instRes.value.content);
        }

        if (auditRes.status === "fulfilled" && Array.isArray(auditRes.value.content)) {
          const remoteAudit: AuditEvent[] = auditRes.value.content.map((row) => ({
            id: row.id.slice(0, 8).toUpperCase(),
            action: row.action,
            actor: row.actorEmail || "system",
            role: row.entityType || "platform",
            target: row.detail || row.entityType || "record",
            result: row.action.includes("REJECT") || row.action.includes("DENIED")
              ? "Denied"
              : "Success",
            timestamp: new Date(row.createdAt).toLocaleString("en-GB", {
              day: "2-digit",
              month: "short",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            }),
            ip: "10.0.x.x",
            correlationId: row.id.slice(0, 12),
          }));
          setAuditLogs([...remoteAudit, ...baseAudit]);
        }
      }
    },
    [authUser, isAuthenticated],
  );

  const hydrate = useCallback(async (reset = false) => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await demoService.load();
      let workflow: PersistedWorkflow | null = null;

      if (!reset) {
        const saved = window.localStorage.getItem(storageKey);
        if (saved) {
          try {
            workflow = JSON.parse(saved) as PersistedWorkflow;
          } catch {
            window.localStorage.removeItem(storageKey);
          }
        }
      }

      const initialApps = workflow?.applications ?? data.applications;
      const initialGuarantees = workflow?.guarantees ?? data.guarantees;

      setApplications(initialApps);
      setGuarantees(initialGuarantees);
      setClaims(data.claims);
      setDisputes(data.disputes);
      setCourtCases(data.courtCases);
      setNotifications(data.notifications);
      setAuditLogs(data.auditLogs);
      setBanks(data.banks);
      setIntegrations(data.integrations);
      setOrganizations(data.organizations);
      setSignatures(data.signatures);
      setBankBranches(data.bankBranches);
      setBankUsers(data.bankUsers);
      setBankRoles(data.bankRoles);
      setApprovalMatrices(data.approvalMatrices);
      setSlaRules(data.slaRules);

      await hydrateFromBackend(initialApps, initialGuarantees, data.claims, data.auditLogs);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load the workspace data.",
      );
    } finally {
      setIsLoading(false);
    }
  }, [hydrateFromBackend]);

  const refreshWorkspaceData = useCallback(async () => {
    await hydrateFromBackend(applications, guarantees, claims, auditLogs);
  }, [applications, auditLogs, claims, guarantees, hydrateFromBackend]);

  useEffect(() => {
    const savedRole = window.localStorage.getItem(roleStorageKey) as DemoRoleId | null;
    const savedLanguage = window.localStorage.getItem(
      languageStorageKey,
    ) as Language | null;
    if (savedRole && demoUsers[savedRole]) setRoleState(savedRole);
    if (savedLanguage === "en" || savedLanguage === "am") {
      setLanguageState(savedLanguage);
    }
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (!isLoading && applications.length > 0) {
      const workflow: PersistedWorkflow = { applications, guarantees };
      window.localStorage.setItem(storageKey, JSON.stringify(workflow));
    }
  }, [applications, guarantees, isLoading]);

  const setRole = useCallback((nextRole: DemoRoleId) => {
    setRoleState(nextRole);
    window.localStorage.setItem(roleStorageKey, nextRole);
  }, []);

  const setLanguage = useCallback((nextLanguage: Language) => {
    setLanguageState(nextLanguage);
    window.localStorage.setItem(languageStorageKey, nextLanguage);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((items) => items.filter((item) => item.id !== id));
  }, []);

  const addToast = useCallback(
    (
      title: string,
      description?: string,
      tone: ToastTone = "success",
    ) => {
      const id = "toast-" + Date.now() + "-" + Math.random();
      setToasts((items) => [...items, { id, title, description, tone }]);
      window.setTimeout(() => dismissToast(id), 4200);
    },
    [dismissToast],
  );

  const markNotificationRead = useCallback((id: string) => {
    setNotifications((items) =>
      items.map((item) => (item.id === id ? { ...item, read: true } : item)),
    );
  }, []);

  const saveDraft = useCallback(
    async (draft: NewGuaranteeDraft) => {
      const current = applications.find((item) => item.id === "app-00942");
      if (!current) return;
      setBusyAction("save-draft");
      try {
        const saved = await applicationService.saveDraft(current, draft);
        setApplications((items) =>
          items.map((item) => (item.id === saved.id ? saved : item)),
        );
        addToast(
          "Draft saved",
          saved.reference + " is available from your applications dashboard.",
        );
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, applications],
  );

  const submitApplication = useCallback(
    async (draft: NewGuaranteeDraft): Promise<Application | null> => {
      const current =
        applications.find((item) => item.id === "app-00942") ?? applications[0];
      if (!current) return null;
      setBusyAction("submit-application");
      try {
        const remote = isAuthenticated
          ? await applicationService.submitRemote({
              ...draft,
              applicant: currentUser.organization || draft.applicant,
            })
          : null;
        const bank = banks.find((item) => item.id === draft.bankId);
        let submitted: Application;

        if (remote) {
          submitted = {
            ...current,
            id: remote.id,
            reference: remote.reference,
            applicant: currentUser.organization || draft.applicant,
            beneficiary: draft.beneficiary,
            bank: bank?.name ?? current.bank,
            bankId: draft.bankId,
            type: draft.type,
            amount: Number(draft.amount.replaceAll(",", "")),
            contractReference: draft.contractReference,
            contractTitle: draft.contractTitle,
            tenderValue: Number(draft.tenderValue.replaceAll(",", "")),
            effectiveDate: draft.effectiveDate,
            expiryDate: draft.expiryDate,
            status: "SUBMITTED",
            submittedAt: new Date(remote.submittedAt).toLocaleString("en-GB", {
              day: "2-digit",
              month: "short",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            }),
            sla: "08h 00m remaining",
            assignee: bank?.name ?? "Guarantee Operations",
          };
          setApplications((items) => [submitted, ...items]);
        } else {
          submitted = await applicationService.submit(current, draft);
          setApplications((items) =>
            items.map((item) => (item.id === submitted.id ? submitted : item)),
          );
        }

        const withEvent = addWorkflowEvent(
          submitted,
          "SUBMITTED",
          "Application submitted to " + (bank?.name ?? submitted.bank),
          currentUser.name + " · " + currentUser.organization,
        );
        setApplications((items) =>
          items.map((item) => (item.id === withEvent.id ? withEvent : item)),
        );
        setNotifications((items) => [
          {
            id: "ntf-" + Date.now(),
            title: "Application submitted",
            message:
              withEvent.reference +
              " was routed to " +
              (bank?.name ?? submitted.bank) +
              ".",
            time: "Just now",
            category: "workflow",
            read: false,
            href: "/applicant/guarantees",
          },
          ...items,
        ]);
        addToast(
          "Application submitted",
          withEvent.reference + " is now in the issuer work queue.",
        );
        return withEvent;
      } catch (cause) {
        addToast(
          "Submission failed",
          cause instanceof Error
            ? cause.message
            : "The application could not be submitted.",
          "danger",
        );
        return null;
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, applications, currentUser, isAuthenticated],
  );

  const approveInstitution = useCallback(
    async (
      id: string,
      status: "ACTIVE" | "SUSPENDED" | "REJECTED",
      reason?: string,
    ) => {
      setBusyAction("inst-" + id);
      try {
        const client = new ApiClient({
          baseUrl: config.apiBaseUrl,
          getToken: currentAccessToken,
        });
        await client.patch(`/api/v1/institutions/${encodeURIComponent(id)}/status`, {
          status,
          reason,
        });
        setLiveInstitutions((items) =>
          items.map((item) => (item.id === id ? { ...item, status } : item)),
        );
        addToast(
          `Institution ${status.toLowerCase()}`,
          status === "ACTIVE"
            ? "The institution and its primary administrator are now active."
            : `Institution status updated to ${status}.`,
          status === "ACTIVE" ? "success" : "warning",
        );
      } finally {
        setBusyAction(null);
      }
    },
    [addToast],
  );

  const transitionApplication = useCallback(
    async (
      id: string,
      status: ApplicationStatus,
      assignee: string,
      eventTitle: string,
      reason?: string,
    ): Promise<Application | null> => {
      const current = applications.find((item) => item.id === id);
      if (!current) return null;
      setBusyAction("transition-" + id);
      try {
        if (UUID_PATTERN.test(id)) {
          await applicationService.transitionRemote(id, status, reason);
        }
        const transitioned = await applicationService.transition(
          current,
          status,
          assignee,
        );
        const actor = currentUser.name + " · " + currentUser.title;
        const withEvent = addWorkflowEvent(
          transitioned,
          status,
          eventTitle,
          actor,
        );
        setApplications((items) =>
          items.map((item) => (item.id === id ? withEvent : item)),
        );
        addToast(
          eventTitle,
          withEvent.reference +
            " is now " +
            status.replaceAll("_", " ").toLowerCase() +
            ".",
        );
        return withEvent;
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, applications, currentUser],
  );

  const issueApplication = useCallback(
    async (id: string): Promise<Guarantee | null> => {
      const current = applications.find((item) => item.id === id);
      if (!current) return null;

      let remoteGuarantee: Awaited<ReturnType<typeof applicationService.issueRemote>> = null;
      if (UUID_PATTERN.test(id)) {
        remoteGuarantee = await applicationService.issueRemote(
          id,
          "Digitally signed and issued",
        );
      }

      const issued = await transitionApplication(
        id,
        "ISSUED",
        "Registry",
        "Guarantee digitally signed and issued",
      );
      if (!issued) return null;

      const suffix = id === "app-00942" ? "004881" : "004882";
      const newGuarantee: Guarantee = remoteGuarantee
        ? {
            id: remoteGuarantee.id,
            reference: remoteGuarantee.reference,
            verificationReference: remoteGuarantee.verificationReference,
            bankGuaranteeNumber: remoteGuarantee.reference,
            applicant: remoteGuarantee.applicantName,
            beneficiary: remoteGuarantee.beneficiaryName,
            bank: remoteGuarantee.issuerName,
            branch: remoteGuarantee.branch || "Head Office",
            type: remoteGuarantee.guaranteeType,
            amount: remoteGuarantee.amount,
            currency: "ETB",
            issueDate: displayDate(String(remoteGuarantee.issueDate).slice(0, 10)),
            expiryDate: displayDate(String(remoteGuarantee.expiryDate).slice(0, 10)),
            contractReference: remoteGuarantee.contractReference || issued.contractReference,
            contractTitle: remoteGuarantee.contractTitle || issued.contractTitle,
            status: "ACTIVE",
            version: remoteGuarantee.version ?? 1,
            publicVisibleAmount: true,
            signatureStatus: "SIGNED",
            documents: [
              {
                id: "doc-" + remoteGuarantee.id,
                name: "Digitally Signed Guarantee.pdf",
                category: "Issued guarantee",
                size: "806 KB",
                date: displayDate(String(remoteGuarantee.issueDate).slice(0, 10)),
                status: "Signed",
                version: "v1",
              },
              ...issued.documents,
            ],
            versions: [
              {
                version: 1,
                kind: "Original",
                effectiveDate: displayDate(String(remoteGuarantee.issueDate).slice(0, 10)),
                reason: "Original issuance",
                signedBy: currentUser.name,
                hash: "sha256…verified",
              },
            ],
            timeline: [
              {
                id: "evt-issue-" + Date.now(),
                title: "Guarantee issued and digitally signed",
                description: "Version 1 published to the NGELP registry",
                date: "Just now",
                actor: currentUser.name + " · Authorized Signatory",
                tone: "success",
              },
              ...issued.timeline,
            ],
          }
        : {
            id: "g-" + suffix,
            reference: "EDGN-2026-" + suffix,
            verificationReference: "EDGN-V-2026-" + suffix,
            bankGuaranteeNumber: "Bank/BG/2026/00" + suffix.slice(-4),
            applicant: issued.applicant,
            beneficiary: issued.beneficiary,
            bank: issued.bank,
            branch: "Bole Branch",
            type: issued.type,
            amount: issued.amount,
            currency: "ETB",
            issueDate: "01 Sep 2026",
            expiryDate: displayDate(issued.expiryDate),
            contractReference: issued.contractReference,
            contractTitle: issued.contractTitle,
            status: "ACTIVE",
            version: 1,
            publicVisibleAmount: true,
            documents: [
              {
                id: "doc-" + suffix,
                name: "Digitally Signed Guarantee.pdf",
                category: "Issued guarantee",
                size: "806 KB",
                date: "01 Sep 2026",
                status: "Signed",
                version: "v1",
              },
              ...issued.documents,
            ],
            versions: [
              {
                version: 1,
                kind: "Original",
                effectiveDate: "01 Sep 2026",
                reason: "Original issuance",
                signedBy: currentUser.name,
                hash: "a83f…19e2",
              },
            ],
            timeline: [
              {
                id: "evt-issue-" + Date.now(),
                title: "Guarantee issued and digitally signed",
                description: "Version 1 published to the NGELP registry",
                date: "01 Sep 2026, just now",
                actor: currentUser.name + " · Authorized Signatory",
                tone: "success",
              },
              ...issued.timeline,
            ],
          };

      setGuarantees((items) => {
        const withoutExisting = items.filter(
          (item) => item.reference !== newGuarantee.reference,
        );
        return [newGuarantee, ...withoutExisting];
      });
      setNotifications((items) => [
        {
          id: "ntf-issued-" + Date.now(),
          title: "Guarantee issued",
          message:
            newGuarantee.reference +
            " is signed, active, and available for verification.",
          time: "Just now",
          category: "workflow",
          read: false,
          href: "/applicant/guarantees/" + newGuarantee.id,
        },
        ...items,
      ]);
      return newGuarantee;
    },
    [applications, currentUser.name, transitionApplication],
  );

  const transitionSignature = useCallback(
    async (id: string, status: SignatureStatus) => {
      setSignatures((items) =>
        items.map((item) =>
          item.id === id
            ? {
                ...item,
                status,
                signatureTimestamp:
                  status === "SIGNED" ? "07 Sep 2026 10:15" : item.signatureTimestamp,
                hash:
                  status === "SIGNED"
                    ? "f4a1c9e80b23d5f17a90c6e42b1f8a35"
                    : item.hash,
              }
            : item,
        ),
      );
      addToast(
        "Signature " + status.toLowerCase(),
        "Document " + id.toUpperCase() + " updated to " + status.replaceAll("_", " ") + ".",
        status === "SIGNED" ? "success" : "info",
      );
    },
    [addToast],
  );

  const updateClaimStatus = useCallback(
    async (id: string, status: ClaimStatus) => {
      setBusyAction("claim-" + id);
      try {
        if (UUID_PATTERN.test(id) && (currentAccessToken() || config.useDevTokens)) {
          const client = new ApiClient({
            baseUrl: config.apiBaseUrl,
            getToken: currentAccessToken,
          });
          await client.patch(`/api/v1/claims/${encodeURIComponent(id)}/status`, {
            status,
          });
        }
        setClaims((items) =>
          items.map((item) =>
            item.id === id
              ? {
                  ...item,
                  status,
                  timeline: [
                    {
                      id: "evt-claim-" + Date.now(),
                      title: "Status updated to " + status.replaceAll("_", " "),
                      description: "Claim workflow progressed.",
                      date: "Just now",
                      actor: currentUser.name + " · " + currentUser.title,
                      tone: status === "REJECTED" ? "danger" : "success",
                    },
                    ...item.timeline,
                  ],
                }
              : item,
          ),
        );
        addToast(
          "Claim updated",
          id + " is now " + status.replaceAll("_", " ").toLowerCase() + ".",
          status === "REJECTED" ? "danger" : "success",
        );
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, currentUser],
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
        let createdRemote: {
          id: string;
          reference: string;
          guaranteeReference: string;
          claimantName: string;
          amount: number;
          reason: string;
          status: string;
          submittedAt: string;
        } | null = null;

        if (isAuthenticated && (currentAccessToken() || config.useDevTokens)) {
          try {
            const client = new ApiClient({
              baseUrl: config.apiBaseUrl,
              getToken: currentAccessToken,
            });
            createdRemote = await client.post("/api/v1/claims", {
              guaranteeReference: claimData.guaranteeReference,
              amount: claimData.amount,
              currency: "ETB",
              reason: claimData.reason,
            });
          } catch {
            // Fall back cleanly if the chosen guarantee is a non-DB fixture.
          }
        }

        const num = Math.floor(185 + Math.random() * 800);
        const claimId = createdRemote?.id ?? `CLM-2026-${String(num).padStart(5, "0")}`;
        const claimRef = createdRemote?.reference ?? claimId;
        const newClaim: Claim = {
          id: claimId,
          reference: claimRef,
          guaranteeReference: claimData.guaranteeReference,
          applicant: claimData.applicant,
          beneficiary: claimData.beneficiary,
          beneficiaryId: "org-beneficiary",
          bank: claimData.bank,
          bankId: "bank-cbe",
          amount: claimData.amount,
          currency: "ETB",
          reason: claimData.reason,
          submittedDate: new Date().toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          }),
          status: "SUBMITTED",
          assignedOfficer: "Guarantee Claims Desk",
          dueDate: "Within 7 business days",
          documents: [
            {
              id: "doc-claim-" + Date.now(),
              name: claimData.documentName || "Formal Claim Demand & Evidence.pdf",
              category: "Claim Evidence",
              size: "1.4 MB",
              date: new Date().toLocaleDateString("en-GB", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              }),
              status: "Signed",
              version: "v1",
            },
          ],
          timeline: [
            {
              id: "evt-claim-" + Date.now(),
              title: "Claim submitted for bank adjudication",
              description: `Demand of ETB ${claimData.amount.toLocaleString()} submitted against ${claimData.guaranteeReference}.`,
              date: "Just now",
              actor: currentUser.name + " · " + currentUser.title,
              tone: "neutral",
            },
          ],
        };
        setClaims((prev) => [newClaim, ...prev]);
        addToast(
          "Claim lodged successfully",
          `${claimRef} has been registered and queued for bank review.`,
          "success",
        );
        return newClaim;
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, currentUser, isAuthenticated],
  );

  const signGuaranteeAsApplicant = useCallback(
    async (guaranteeId: string) => {
      setBusyAction("sign-applicant-" + guaranteeId);
      try {
        await new Promise((resolve) => window.setTimeout(resolve, 450));
        setGuarantees((items) =>
          items.map((item) =>
            item.id === guaranteeId || item.reference === guaranteeId
              ? {
                  ...item,
                  signatureStatus: "SIGNED" as SignatureStatus,
                  timeline: [
                    {
                      id: "evt-sign-" + Date.now(),
                      title: "Applicant PKI confirm signature applied",
                      description:
                        "Cryptographic digital attestation verified via Institutional PKI profile.",
                      date: "07 Sep 2026, just now",
                      actor: demoUsers[role].name + " · Authorized Representative",
                      tone: "success" as const,
                    },
                    ...item.timeline,
                  ],
                }
              : item,
          ),
        );
        addToast(
          "Applicant signature confirmed",
          `Digital PKI attestation applied to ${guaranteeId}.`,
          "success",
        );
      } finally {
        setBusyAction(null);
      }
    },
    [addToast, role],
  );

  const createBankUser = useCallback(
    async (user: Omit<BankUser, "id">): Promise<BankUser> => {
      setBusyAction("create-user");
      try {
        await new Promise((resolve) => window.setTimeout(resolve, 520));
        const newUser: BankUser = {
          ...user,
          id: "bu-" + Date.now(),
          createdAt: "07 Sep 2026",
          lastLogin: "Never",
        };
        setBankUsers((items) => [newUser, ...items]);
        addToast("User created", user.fullName + " was added as " + user.role + ".");
        return newUser;
      } finally {
        setBusyAction(null);
      }
    },
    [addToast],
  );

  const updateBankUser = useCallback(
    async (id: string, patch: Partial<BankUser>) => {
      setBusyAction("update-user");
      try {
        await new Promise((resolve) => window.setTimeout(resolve, 420));
        setBankUsers((items) =>
          items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
        );
        addToast("User updated", "The bank user record was updated.");
      } finally {
        setBusyAction(null);
      }
    },
    [addToast],
  );

  const deleteBankUser = useCallback(
    async (id: string) => {
      setBusyAction("delete-user");
      try {
        await new Promise((resolve) => window.setTimeout(resolve, 420));
        setBankUsers((items) => items.filter((item) => item.id !== id));
        addToast("User deactivated", "The bank user was deactivated.", "info");
      } finally {
        setBusyAction(null);
      }
    },
    [addToast],
  );

  const createBranch = useCallback(
    async (branch: Omit<BankBranch, "id">): Promise<BankBranch> => {
      setBusyAction("create-branch");
      try {
        await new Promise((resolve) => window.setTimeout(resolve, 520));
        const newBranch: BankBranch = {
          ...branch,
          id: "br-" + Date.now(),
        };
        setBankBranches((items) => [newBranch, ...items]);
        addToast("Branch created", branch.name + " was added.");
        return newBranch;
      } finally {
        setBusyAction(null);
      }
    },
    [addToast],
  );

  const updateBranch = useCallback(
    async (id: string, patch: Partial<BankBranch>) => {
      setBusyAction("update-branch");
      try {
        await new Promise((resolve) => window.setTimeout(resolve, 420));
        setBankBranches((items) =>
          items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
        );
        addToast("Branch updated", "The branch record was updated.");
      } finally {
        setBusyAction(null);
      }
    },
    [addToast],
  );

  const createApprovalMatrix = useCallback(
    async (matrix: Omit<ApprovalMatrix, "id">): Promise<ApprovalMatrix> => {
      setBusyAction("create-matrix");
      try {
        await new Promise((resolve) => window.setTimeout(resolve, 520));
        const newMatrix: ApprovalMatrix = {
          ...matrix,
          id: "am-" + Date.now(),
        };
        setApprovalMatrices((items) => [newMatrix, ...items]);
        addToast("Matrix rule created", "The approval matrix rule was added.");
        return newMatrix;
      } finally {
        setBusyAction(null);
      }
    },
    [addToast],
  );

  const updateApprovalMatrix = useCallback(
    async (id: string, patch: Partial<ApprovalMatrix>) => {
      setBusyAction("update-matrix");
      try {
        await new Promise((resolve) => window.setTimeout(resolve, 420));
        setApprovalMatrices((items) =>
          items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
        );
        addToast("Matrix rule updated", "The approval matrix rule was updated.");
      } finally {
        setBusyAction(null);
      }
    },
    [addToast],
  );

  const createSlaRule = useCallback(
    async (rule: Omit<SlaRule, "id">): Promise<SlaRule> => {
      setBusyAction("create-sla");
      try {
        await new Promise((resolve) => window.setTimeout(resolve, 520));
        const newRule: SlaRule = {
          ...rule,
          id: "sla-" + Date.now(),
        };
        setSlaRules((items) => [newRule, ...items]);
        addToast("SLA rule created", "The SLA rule was added.");
        return newRule;
      } finally {
        setBusyAction(null);
      }
    },
    [addToast],
  );

  const updateSlaRule = useCallback(
    async (id: string, patch: Partial<SlaRule>) => {
      setBusyAction("update-sla");
      try {
        await new Promise((resolve) => window.setTimeout(resolve, 420));
        setSlaRules((items) =>
          items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
        );
        addToast("SLA rule updated", "The SLA rule was updated.");
      } finally {
        setBusyAction(null);
      }
    },
    [addToast],
  );

  const resetDemo = useCallback(async () => {
    window.localStorage.removeItem(storageKey);
    setRole("applicant");
    await hydrate(true);
    addToast(
      "Demo reset",
      "The connected presentation workflow is back at its starting state.",
      "info",
    );
  }, [addToast, hydrate, setRole]);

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
      lifecycleRequests,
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
      refreshWorkspaceData,
      approveInstitution,
      saveDraft,
      submitApplication,
      transitionApplication,
      issueApplication,
      transitionSignature,
      updateClaimStatus,
      createClaim,
      signGuaranteeAsApplicant,
      createBankUser,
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
      lifecycleRequests,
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
      refreshWorkspaceData,
      approveInstitution,
      saveDraft,
      submitApplication,
      transitionApplication,
      issueApplication,
      transitionSignature,
      updateClaimStatus,
      createClaim,
      signGuaranteeAsApplicant,
      createBankUser,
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
