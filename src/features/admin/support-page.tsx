"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  KeyRound,
  LifeBuoy,
  LockOpen,
  MessagesSquare,
  Plus,
  RefreshCw,
  Unlock,
  Users,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button, buttonStyles } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { DataTable, type DataColumn } from "@/components/shared/data-table";
import { DetailDrawer } from "@/components/shared/detail-drawer";
import { EmptyState } from "@/components/shared/states";
import { StatusBadge } from "@/components/ui/status-badge";
import { Field, Input, Select, Textarea } from "@/components/ui/form-controls";
import { ApiClient } from "@/lib/api-client";
import { config } from "@/config/runtime";
import { currentAccessToken } from "@/services/auth.service";
import { useDemo } from "@/store/demo-store";

export type SupportView = "overview" | "tickets" | "new" | "onboarding" | "access";

interface SupportTicket {
  id: string;
  reference: string;
  institutionId: string | null;
  institutionName?: string | null;
  requesterName: string;
  requesterEmail: string;
  requesterRole: string;
  category: string;
  subject: string;
  description: string;
  priority: string;
  status: string;
  assignedToUserId?: string | null;
  assigneeName?: string | null;
  escalationReason?: string | null;
  resolutionSummary?: string | null;
  createdAt: string;
  events?: Array<{
    id: string;
    event_type: string;
    from_status: string | null;
    to_status: string;
    actor_name: string;
    actor_role: string;
    visibility: string;
    detail: string;
    created_at: string;
  }>;
}

interface SupportDashboardData {
  openCount: number;
  pendingOnboardingCount: number;
  lockedAccountsCount: number;
  degradedIntegrationsCount: number;
  byStatus: Record<string, number>;
  byCategory: Record<string, number>;
  recent: SupportTicket[];
}

interface OnboardingRow {
  id: string;
  code: string;
  legal_name: string;
  institution_type: string;
  status: string;
  onboarding_status: string | null;
  onboarding_stage: string | null;
  contact_email: string | null;
  region: string | null;
  city: string | null;
  branch_count: number;
}

interface AccountRow {
  id: string;
  email: string;
  full_name: string;
  job_title: string | null;
  status: string;
  role_code: string;
  failed_login_count: number;
  locked_until: string | null;
  last_login_at: string | null;
  institution_name: string | null;
  institution_code: string | null;
}

interface SupportOfficer {
  id: string;
  full_name: string;
  email: string;
  role_code: string;
}

interface AccessGrantRow {
  id: string;
  scope: string;
  purpose: string;
  status: string;
  expires_at: string;
  institution_name: string | null;
  granted_to_name: string | null;
  created_at: string;
}

function formatDateTime(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function SupportPage({ view = "overview" }: { view?: SupportView }) {
  const { addToast } = useDemo();
  const client = useMemo(
    () =>
      new ApiClient({
        baseUrl: config.apiBaseUrl,
        getToken: currentAccessToken,
      }),
    [],
  );

  const [dashboard, setDashboard] = useState<SupportDashboardData | null>(null);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [officers, setOfficers] = useState<SupportOfficer[]>([]);
  const [onboardingRows, setOnboardingRows] = useState<OnboardingRow[]>([]);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const [ticketQuery, setTicketQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [onboardingQuery, setOnboardingQuery] = useState("");
  const [accountQuery, setAccountQuery] = useState("");

  const [newCategory, setNewCategory] = useState("ACCOUNT_ACCESS");
  const [newPriority, setNewPriority] = useState("NORMAL");
  const [newSubject, setNewSubject] = useState("");
  const [newDescription, setNewDescription] = useState("");

  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [grants, setGrants] = useState<AccessGrantRow[]>([]);
  const [assigneeId, setAssigneeId] = useState("");
  const [transitionStatus, setTransitionStatus] = useState("IN_PROGRESS");
  const [transitionNote, setTransitionNote] = useState("");
  const [commentText, setCommentText] = useState("");
  const [commentVisibility, setCommentVisibility] = useState<"PUBLIC" | "INTERNAL">("PUBLIC");
  const [grantScope, setGrantScope] = useState<
    "ACCOUNT_DIAGNOSTICS" | "ONBOARDING_REVIEW" | "INTEGRATION_LOGS" | "BRANCH_DIAGNOSTICS"
  >("ACCOUNT_DIAGNOSTICS");
  const [grantPurpose, setGrantPurpose] = useState("");
  const [grantMinutes, setGrantMinutes] = useState("60");

  const [unlockTarget, setUnlockTarget] = useState<AccountRow | null>(null);
  const [unlockReason, setUnlockReason] = useState("");
  const [unlockTicketRef, setUnlockTicketRef] = useState("");

  const loadView = useCallback(async () => {
    setLoading(true);
    try {
      if (view === "overview") {
        const res = await client.get<SupportDashboardData>("/api/v1/support/dashboard");
        setDashboard(res);
      } else if (view === "tickets") {
        const params = new URLSearchParams();
        if (statusFilter !== "ALL") params.set("status", statusFilter);
        if (categoryFilter !== "ALL") params.set("category", categoryFilter);
        if (ticketQuery.trim()) params.set("search", ticketQuery.trim());
        const [ticketRes, offRes] = await Promise.all([
          client.get<{ content: SupportTicket[] }>(`/api/v1/support/tickets?${params.toString()}`),
          client.get<{ content: SupportOfficer[] }>("/api/v1/support/officers").catch(() => ({ content: [] })),
        ]);
        setTickets(ticketRes.content ?? []);
        setOfficers(offRes.content ?? []);
      } else if (view === "onboarding") {
        const q = onboardingQuery.trim()
          ? `?search=${encodeURIComponent(onboardingQuery.trim())}`
          : "";
        const res = await client.get<{ content: OnboardingRow[] }>(`/api/v1/support/onboarding${q}`);
        setOnboardingRows(res.content ?? []);
      } else if (view === "access") {
        const q = accountQuery.trim()
          ? `?search=${encodeURIComponent(accountQuery.trim())}`
          : "";
        const res = await client.get<{ content: AccountRow[] }>(`/api/v1/support/accounts${q}`);
        setAccounts(res.content ?? []);
      }
    } catch (cause) {
      addToast(
        "Support data load failed",
        cause instanceof Error ? cause.message : "Could not load support data.",
        "danger",
      );
    } finally {
      setLoading(false);
    }
  }, [client, view, statusFilter, categoryFilter, ticketQuery, onboardingQuery, accountQuery, addToast]);

  useEffect(() => {
    void loadView();
  }, [loadView]);

  const openTicketDetail = async (ticket: SupportTicket) => {
    setSelectedTicket(ticket);
    setAssigneeId(ticket.assignedToUserId ?? "");
    setTransitionNote("");
    setCommentText("");
    setGrantPurpose("");
    try {
      const [full, grantsRes] = await Promise.all([
        client.get<SupportTicket>(`/api/v1/support/tickets/${encodeURIComponent(ticket.id)}`),
        client.get<{ content: AccessGrantRow[] }>(
          `/api/v1/support/tickets/${encodeURIComponent(ticket.id)}/access-grants`,
        ),
      ]);
      setSelectedTicket(full);
      setAssigneeId(full.assignedToUserId ?? "");
      setGrants(grantsRes.content ?? []);
    } catch {
      setGrants([]);
    }
  };

  const createTicket = async () => {
    if (newSubject.trim().length < 4 || newDescription.trim().length < 10) return;
    setBusy("create");
    try {
      const created = await client.post<SupportTicket>("/api/v1/support/tickets", {
        category: newCategory,
        priority: newPriority,
        subject: newSubject.trim(),
        description: newDescription.trim(),
      });
      addToast("Support ticket created", `Reference ${created.reference} logged.`);
      setNewSubject("");
      setNewDescription("");
    } catch (cause) {
      addToast(
        "Create ticket failed",
        cause instanceof Error ? cause.message : "Could not create support ticket.",
        "danger",
      );
    } finally {
      setBusy(null);
    }
  };

  const assignTicket = async () => {
    if (!selectedTicket || !assigneeId) return;
    setBusy("assign");
    try {
      const updated = await client.post<SupportTicket>(
        `/api/v1/support/tickets/${encodeURIComponent(selectedTicket.id)}/assign`,
        { assigneeUserId: assigneeId },
      );
      setSelectedTicket(updated);
      addToast("Ticket assigned", `${updated.reference} assigned.`);
      await loadView();
    } catch (cause) {
      addToast("Assignment failed", cause instanceof Error ? cause.message : "Failed", "danger");
    } finally {
      setBusy(null);
    }
  };

  const transitionTicket = async () => {
    if (!selectedTicket || transitionNote.trim().length < 3) return;
    setBusy("transition");
    try {
      const updated = await client.post<SupportTicket>(
        `/api/v1/support/tickets/${encodeURIComponent(selectedTicket.id)}/transition`,
        { targetStatus: transitionStatus, note: transitionNote.trim() },
      );
      setSelectedTicket(updated);
      setTransitionNote("");
      addToast("Ticket status updated", `${updated.reference} → ${transitionStatus}.`);
      await loadView();
    } catch (cause) {
      addToast("Transition failed", cause instanceof Error ? cause.message : "Failed", "danger");
    } finally {
      setBusy(null);
    }
  };

  const addComment = async () => {
    if (!selectedTicket || !commentText.trim()) return;
    setBusy("comment");
    try {
      const updated = await client.post<SupportTicket>(
        `/api/v1/support/tickets/${encodeURIComponent(selectedTicket.id)}/comments`,
        { detail: commentText.trim(), visibility: commentVisibility },
      );
      setSelectedTicket(updated);
      setCommentText("");
      addToast("Comment recorded", "Support ticket timeline updated.");
    } catch (cause) {
      addToast("Comment failed", cause instanceof Error ? cause.message : "Failed", "danger");
    } finally {
      setBusy(null);
    }
  };

  const requestGrant = async () => {
    if (!selectedTicket || grantPurpose.trim().length < 5) return;
    setBusy("grant");
    try {
      await client.post(
        `/api/v1/support/tickets/${encodeURIComponent(selectedTicket.id)}/access-grants`,
        {
          scope: grantScope,
          purpose: grantPurpose.trim(),
          institutionId: selectedTicket.institutionId ?? undefined,
          durationMinutes: grantMinutes,
        },
      );
      const grantsRes = await client.get<{ content: AccessGrantRow[] }>(
        `/api/v1/support/tickets/${encodeURIComponent(selectedTicket.id)}/access-grants`,
      );
      setGrants(grantsRes.content ?? []);
      setGrantPurpose("");
      addToast("Purpose-bound access granted", "Audited diagnostic grant created.");
    } catch (cause) {
      addToast("Grant failed", cause instanceof Error ? cause.message : "Failed", "danger");
    } finally {
      setBusy(null);
    }
  };

  const revokeGrant = async (grantId: string) => {
    if (!selectedTicket) return;
    setBusy(`revoke-${grantId}`);
    try {
      await client.post(`/api/v1/support/access-grants/${encodeURIComponent(grantId)}/revoke`, {});
      const grantsRes = await client.get<{ content: AccessGrantRow[] }>(
        `/api/v1/support/tickets/${encodeURIComponent(selectedTicket.id)}/access-grants`,
      );
      setGrants(grantsRes.content ?? []);
      addToast("Access grant revoked", "Temporary diagnostic access revoked.");
    } catch (cause) {
      addToast("Revoke failed", cause instanceof Error ? cause.message : "Failed", "danger");
    } finally {
      setBusy(null);
    }
  };

  const submitUnlock = async () => {
    if (!unlockTarget || unlockReason.trim().length < 5) return;
    setBusy(`unlock-${unlockTarget.id}`);
    try {
      await client.post(`/api/v1/support/accounts/${encodeURIComponent(unlockTarget.id)}/unlock`, {
        reason: unlockReason.trim(),
        ticketId: unlockTicketRef.trim() || undefined,
      });
      addToast("Account unlocked", `Login lockout cleared for ${unlockTarget.email}.`);
      setUnlockTarget(null);
      setUnlockReason("");
      setUnlockTicketRef("");
      await loadView();
    } catch (cause) {
      addToast("Unlock failed", cause instanceof Error ? cause.message : "Failed", "danger");
    } finally {
      setBusy(null);
    }
  };

  const ticketColumns: DataColumn<SupportTicket>[] = [
    {
      key: "reference",
      header: "Ticket",
      render: (item) => (
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-bold text-[#07182C]">{item.reference}</span>
            <StatusBadge status={item.status} />
            <StatusBadge status={item.priority} />
          </div>
          <p className="mt-0.5 text-xs font-medium text-slate-800">{item.subject}</p>
        </div>
      ),
    },
    {
      key: "requester",
      header: "Requester & Scope",
      render: (item) => (
        <div className="text-xs">
          <p className="font-medium text-slate-800">{item.requesterName}</p>
          <p className="text-[11px] text-slate-500">
            {item.institutionName ?? item.requesterRole} · {item.category}
          </p>
        </div>
      ),
    },
    {
      key: "assignee",
      header: "Assignee",
      render: (item) => (
        <span className="text-xs text-slate-700">{item.assigneeName ?? "Unassigned"}</span>
      ),
    },
    {
      key: "createdAt",
      header: "Logged",
      render: (item) => <span className="text-xs text-slate-500">{formatDateTime(item.createdAt)}</span>,
    },
  ];

  const onboardingColumns: DataColumn<OnboardingRow>[] = [
    {
      key: "institution",
      header: "Institution",
      render: (row) => (
        <div>
          <p className="text-xs font-semibold text-[#07182C]">
            {row.legal_name} ({row.code})
          </p>
          <p className="text-[11px] text-slate-500">
            {row.institution_type.replaceAll("_", " ")} · {row.city ?? "—"}, {row.region ?? "—"}
          </p>
        </div>
      ),
    },
    {
      key: "stage",
      header: "Onboarding Stage",
      render: (row) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge status={row.status} />
          {row.onboarding_stage ? <StatusBadge status={row.onboarding_stage} /> : null}
        </div>
      ),
    },
    {
      key: "branches",
      header: "Branches & Contact",
      render: (row) => (
        <div className="text-xs">
          <p className="text-slate-700">{row.branch_count} branch(es)</p>
          <p className="text-[11px] text-slate-500">{row.contact_email ?? "—"}</p>
        </div>
      ),
    },
  ];

  const accountColumns: DataColumn<AccountRow>[] = [
    {
      key: "user",
      header: "User Account",
      render: (row) => (
        <div>
          <div className="flex items-center gap-2">
            <p className="text-xs font-semibold text-[#07182C]">{row.full_name}</p>
            <StatusBadge status={row.status} />
          </div>
          <p className="text-[11px] text-slate-500">
            {row.email} · {row.role_code}
          </p>
        </div>
      ),
    },
    {
      key: "institution",
      header: "Institution",
      render: (row) => (
        <span className="text-xs text-slate-700">
          {row.institution_name ? `${row.institution_name} (${row.institution_code})` : "Platform"}
        </span>
      ),
    },
    {
      key: "lockout",
      header: "Access State",
      render: (row) => {
        const locked = Boolean(row.locked_until && new Date(row.locked_until).getTime() > Date.now()) || row.failed_login_count >= 5;
        return (
          <div className="text-xs">
            {locked ? (
              <StatusBadge status="FAILED" label={`Locked (${row.failed_login_count} fails)`} />
            ) : (
              <StatusBadge status="ACTIVE" label="Unlocked" />
            )}
            <p className="mt-0.5 text-[11px] text-slate-400">
              Last login: {formatDateTime(row.last_login_at)}
            </p>
          </div>
        );
      },
    },
    {
      key: "actions",
      header: "Actions",
      render: (row) => (
        <Button
          size="sm"
          variant="outline"
          disabled={row.role_code === "PLATFORM_OPERATOR"}
          onClick={() => {
            setUnlockTarget(row);
            setUnlockReason("");
            setUnlockTicketRef("");
          }}
        >
          <Unlock className="size-3.5" />
          Clear lockout
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={
          view === "tickets"
            ? "Support Tickets"
            : view === "new"
              ? "Create Support Ticket"
              : view === "onboarding"
                ? "Institution Onboarding Assistance"
                : view === "access"
                  ? "User Account & Access Troubleshooting"
                  : "Platform Support Dashboard"
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => void loadView()} loading={loading}>
              <RefreshCw className="size-4" />
              Refresh
            </Button>
            <Link href="/admin/support/new" className={buttonStyles("primary")}>
              <Plus className="size-4" />
              New ticket
            </Link>
          </div>
        }
      />

      {view === "overview" ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Open support tickets"
              value={String(dashboard?.openCount ?? 0)}
              icon={MessagesSquare}
              tone="navy"
              helper="Unresolved queue"
            />
            <StatCard
              label="Pending onboarding"
              value={String(dashboard?.pendingOnboardingCount ?? 0)}
              icon={Building2}
              tone="amber"
              helper="Institutions awaiting review"
            />
            <StatCard
              label="Locked accounts"
              value={String(dashboard?.lockedAccountsCount ?? 0)}
              icon={LockOpen}
              tone="rose"
              helper="Failed-login lockouts"
            />
            <StatCard
              label="Degraded integrations"
              value={String(dashboard?.degradedIntegrationsCount ?? 0)}
              icon={AlertTriangle}
              tone="teal"
              helper="Adapter health alerts"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Link href="/admin/support/tickets" className="rounded-xl border border-slate-200 bg-white p-5 transition hover:border-[#093566]">
              <LifeBuoy className="size-5 text-[#093566]" />
              <p className="mt-3 text-sm font-semibold text-[#07182C]">Ticket Queue</p>
            </Link>
            <Link href="/admin/support/onboarding" className="rounded-xl border border-slate-200 bg-white p-5 transition hover:border-[#093566]">
              <Building2 className="size-5 text-[#093566]" />
              <p className="mt-3 text-sm font-semibold text-[#07182C]">Institution Onboarding</p>
            </Link>
            <Link href="/admin/support/access" className="rounded-xl border border-slate-200 bg-white p-5 transition hover:border-[#093566]">
              <Users className="size-5 text-[#093566]" />
              <p className="mt-3 text-sm font-semibold text-[#07182C]">Account Access Recovery</p>
            </Link>
          </div>

          <Card className="overflow-hidden">
            <CardHeader
              title="Recent Support Tickets"
              action={
                <Link href="/admin/support/tickets" className="text-xs font-semibold text-[#093566] hover:underline">
                  View all tickets →
                </Link>
              }
            />
            <DataTable
              rows={dashboard?.recent ?? []}
              columns={ticketColumns}
              getRowKey={(item) => item.id}
              onRowClick={(item) => void openTicketDetail(item)}
              empty={<EmptyState title="No support tickets yet" description="Logged platform support requests will appear here." />}
            />
          </Card>
        </>
      ) : null}

      {view === "tickets" ? (
        <Card className="overflow-hidden">
          <div className="grid gap-3 border-b border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-3">
            <Input
              placeholder="Search reference, subject, requester..."
              value={ticketQuery}
              onChange={(e) => setTicketQuery(e.target.value)}
            />
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="ALL">All statuses</option>
              <option value="OPEN">Open</option>
              <option value="ASSIGNED">Assigned</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="WAITING_FOR_USER">Waiting for User</option>
              <option value="ESCALATED">Escalated</option>
              <option value="RESOLVED">Resolved</option>
              <option value="CLOSED">Closed</option>
            </Select>
            <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="ALL">All categories</option>
              <option value="ACCOUNT_ACCESS">Account Access</option>
              <option value="ONBOARDING">Onboarding</option>
              <option value="BRANCH">Branch</option>
              <option value="INTEGRATION">Integration</option>
              <option value="INCIDENT">Incident</option>
              <option value="FINANCIAL">Financial</option>
              <option value="TECHNICAL">Technical</option>
              <option value="GENERAL">General</option>
            </Select>
          </div>
          <DataTable
            rows={tickets}
            columns={ticketColumns}
            getRowKey={(item) => item.id}
            onRowClick={(item) => void openTicketDetail(item)}
            empty={<EmptyState title="No tickets match" description="Adjust filters or log a new support ticket." />}
          />
        </Card>
      ) : null}

      {view === "new" ? (
        <Card>
          <CardHeader title="Log Support Ticket" />
          <CardContent className="grid gap-5 sm:grid-cols-2">
            <Field label="Category" required>
              <Select value={newCategory} onChange={(e) => setNewCategory(e.target.value)}>
                <option value="ACCOUNT_ACCESS">Account Access</option>
                <option value="ONBOARDING">Institution Onboarding</option>
                <option value="BRANCH">Branch Support</option>
                <option value="INTEGRATION">Integration Issue</option>
                <option value="INCIDENT">System Incident</option>
                <option value="FINANCIAL">Financial Inquiry</option>
                <option value="TECHNICAL">Technical</option>
                <option value="GENERAL">General</option>
              </Select>
            </Field>
            <Field label="Priority">
              <Select value={newPriority} onChange={(e) => setNewPriority(e.target.value)}>
                <option value="LOW">LOW</option>
                <option value="NORMAL">NORMAL</option>
                <option value="HIGH">HIGH</option>
                <option value="URGENT">URGENT</option>
              </Select>
            </Field>
            <Field label="Subject" required className="sm:col-span-2">
              <Input
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                placeholder="Brief summary of the support request"
              />
            </Field>
            <Field label="Description" required className="sm:col-span-2">
              <Textarea
                rows={5}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Provide technical details, affected institution/account, and steps observed..."
              />
            </Field>
            <div className="sm:col-span-2 flex justify-end">
              <Button
                loading={busy === "create"}
                disabled={newSubject.trim().length < 4 || newDescription.trim().length < 10}
                onClick={() => void createTicket()}
              >
                <CheckCircle2 className="size-4" />
                Submit support ticket
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {view === "onboarding" ? (
        <Card className="overflow-hidden">
          <div className="border-b border-slate-200 bg-slate-50/70 p-4">
            <Input
              placeholder="Search institution name, code, or email..."
              value={onboardingQuery}
              onChange={(e) => setOnboardingQuery(e.target.value)}
              className="max-w-md"
            />
          </div>
          <DataTable
            rows={onboardingRows}
            columns={onboardingColumns}
            getRowKey={(row) => row.id}
            empty={<EmptyState title="No institutions found" description="No onboarding records match your search." />}
          />
        </Card>
      ) : null}

      {view === "access" ? (
        <Card className="overflow-hidden">
          <div className="border-b border-slate-200 bg-slate-50/70 p-4">
            <Input
              placeholder="Search user email, full name, or institution..."
              value={accountQuery}
              onChange={(e) => setAccountQuery(e.target.value)}
              className="max-w-md"
            />
          </div>
          <DataTable
            rows={accounts}
            columns={accountColumns}
            getRowKey={(row) => row.id}
            empty={<EmptyState title="No user accounts found" description="No accounts match your search." />}
          />
        </Card>
      ) : null}

      <DetailDrawer
        open={selectedTicket !== null}
        onClose={() => setSelectedTicket(null)}
        title={selectedTicket ? `${selectedTicket.reference}: ${selectedTicket.subject}` : "Ticket"}
        description={selectedTicket ? `${selectedTicket.category} · ${selectedTicket.priority}` : undefined}
        size="xl"
      >
        {selectedTicket ? (
          <div className="space-y-5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <div>
                <p className="font-semibold text-slate-900">
                  {selectedTicket.requesterName} ({selectedTicket.requesterEmail})
                </p>
                <p className="text-slate-500">
                  {selectedTicket.institutionName ?? selectedTicket.requesterRole} · Logged{" "}
                  {formatDateTime(selectedTicket.createdAt)}
                </p>
              </div>
              <StatusBadge status={selectedTicket.status} />
            </div>

            <div className="rounded-lg border border-slate-200 p-3.5">
              <p className="font-semibold text-slate-700">Issue Description</p>
              <p className="mt-1 whitespace-pre-wrap leading-5 text-slate-600">{selectedTicket.description}</p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Card>
                <CardHeader title="Assign Support Officer" />
                <CardContent className="space-y-3">
                  <Select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
                    <option value="">Select officer...</option>
                    {officers.map((off) => (
                      <option key={off.id} value={off.id}>
                        {off.full_name} ({off.role_code})
                      </option>
                    ))}
                  </Select>
                  <Button size="sm" loading={busy === "assign"} disabled={!assigneeId} onClick={() => void assignTicket()}>
                    Assign ticket
                  </Button>
                </CardContent>
              </Card>

              <Card>
                <CardHeader title="Transition Status" />
                <CardContent className="space-y-3">
                  <Select value={transitionStatus} onChange={(e) => setTransitionStatus(e.target.value)}>
                    <option value="IN_PROGRESS">IN_PROGRESS</option>
                    <option value="WAITING_FOR_USER">WAITING_FOR_USER</option>
                    <option value="ESCALATED">ESCALATED</option>
                    <option value="RESOLVED">RESOLVED</option>
                    <option value="CLOSED">CLOSED</option>
                  </Select>
                  <Input
                    value={transitionNote}
                    onChange={(e) => setTransitionNote(e.target.value)}
                    placeholder="Resolution or transition note..."
                  />
                  <Button
                    size="sm"
                    loading={busy === "transition"}
                    disabled={transitionNote.trim().length < 3}
                    onClick={() => void transitionTicket()}
                  >
                    Update status
                  </Button>
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader title="Purpose-Bound Diagnostic Access Grants" />
              <CardContent className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <Select
                    value={grantScope}
                    onChange={(e) => setGrantScope(e.target.value as typeof grantScope)}
                  >
                    <option value="ACCOUNT_DIAGNOSTICS">ACCOUNT_DIAGNOSTICS</option>
                    <option value="ONBOARDING_REVIEW">ONBOARDING_REVIEW</option>
                    <option value="INTEGRATION_LOGS">INTEGRATION_LOGS</option>
                    <option value="BRANCH_DIAGNOSTICS">BRANCH_DIAGNOSTICS</option>
                  </Select>
                  <Input
                    value={grantPurpose}
                    onChange={(e) => setGrantPurpose(e.target.value)}
                    placeholder="Audited diagnostic justification..."
                  />
                  <div className="flex gap-2">
                    <Select value={grantMinutes} onChange={(e) => setGrantMinutes(e.target.value)}>
                      <option value="30">30 min</option>
                      <option value="60">60 min</option>
                      <option value="120">2 hours</option>
                    </Select>
                    <Button
                      size="sm"
                      loading={busy === "grant"}
                      disabled={grantPurpose.trim().length < 5}
                      onClick={() => void requestGrant()}
                    >
                      <KeyRound className="size-3.5" />
                      Grant
                    </Button>
                  </div>
                </div>
                {grants.length > 0 ? (
                  <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                    {grants.map((g) => (
                      <div key={g.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-800">{g.scope}</span>
                            <StatusBadge status={g.status} />
                          </div>
                          <p className="text-slate-500">{g.purpose} · Expires {formatDateTime(g.expires_at)}</p>
                        </div>
                        {g.status === "ACTIVE" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            loading={busy === `revoke-${g.id}`}
                            onClick={() => void revokeGrant(g.id)}
                          >
                            Revoke
                          </Button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : null}
              </CardContent>
            </Card>

            <Card>
              <CardHeader title="Communication & Activity History" />
              <CardContent className="space-y-4">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Select
                    value={commentVisibility}
                    onChange={(e) => setCommentVisibility(e.target.value as "PUBLIC" | "INTERNAL")}
                    className="sm:w-36"
                  >
                    <option value="PUBLIC">Public</option>
                    <option value="INTERNAL">Internal note</option>
                  </Select>
                  <Input
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Add communication update or internal diagnostic note..."
                    className="flex-1"
                  />
                  <Button size="sm" loading={busy === "comment"} disabled={!commentText.trim()} onClick={() => void addComment()}>
                    Post
                  </Button>
                </div>

                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {(selectedTicket.events ?? []).length === 0 ? (
                    <p className="p-3 text-slate-500">No events logged yet.</p>
                  ) : (
                    selectedTicket.events!.map((ev) => (
                      <div key={ev.id} className="px-3 py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-800">
                            {ev.event_type} ({ev.visibility})
                          </span>
                          <span className="text-[11px] text-slate-400">{formatDateTime(ev.created_at)}</span>
                        </div>
                        <p className="mt-1 text-slate-600">{ev.detail}</p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {ev.actor_name} · {ev.actor_role}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        ) : null}
      </DetailDrawer>

      <DetailDrawer
        open={unlockTarget !== null}
        onClose={() => setUnlockTarget(null)}
        title="Clear User Login Lockout"
        description={unlockTarget ? `${unlockTarget.full_name} (${unlockTarget.email})` : undefined}
        footer={
          <>
            <Button variant="outline" onClick={() => setUnlockTarget(null)}>
              Cancel
            </Button>
            <Button
              disabled={unlockReason.trim().length < 5}
              loading={unlockTarget ? busy === `unlock-${unlockTarget.id}` : false}
              onClick={() => void submitUnlock()}
            >
              <LockOpen className="size-4" />
              Confirm unlock
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Support Ticket Reference (Optional)">
            <Input
              value={unlockTicketRef}
              onChange={(e) => setUnlockTicketRef(e.target.value)}
              placeholder="e.g. ST-2026-000001"
            />
          </Field>
          <Field label="Verification & Unlock Reason" required>
            <Textarea
              rows={4}
              value={unlockReason}
              onChange={(e) => setUnlockReason(e.target.value)}
              placeholder="Describe identity verification completed before clearing failed-login lockout..."
            />
          </Field>
        </div>
      </DetailDrawer>
    </div>
  );
}
