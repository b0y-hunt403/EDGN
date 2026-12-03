"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Building2,
  ClipboardCheck,
  FileClock,
  ListChecks,
  ReceiptText,
  ShieldCheck,
  Stamp,
  UserRound,
} from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { buttonStyles } from "@/components/ui/button";
import { StatCard } from "@/components/shared/stat-card";
import { DataTable, type DataColumn } from "@/components/shared/data-table";
import { StatusBadge, PriorityBadge } from "@/components/ui/status-badge";
import {
  ActivityBarCard,
  AnalyticsHeroCard,
  DashboardToolbar,
  TargetGaugeCard,
} from "@/components/shared/dashboard-widgets";
import { useDemo } from "@/store/demo-store";
import { useAuth } from "@/store/auth-store";
import { formatMoney } from "@/lib/utils";
import type { Application } from "@/types";

const BANK_ROLE_TITLES: Record<string, string> = {
  "bank-admin": "Institution Admin",
  "bank-maker": "Issuer Maker",
  "bank-checker": "Issuer Checker",
  "bank-approver": "Issuer Approver",
};

export function BankDashboard() {
  const { role, currentUser, myInstitution, applications, guarantees, claims, dashboardReport } = useDemo();
  const { user } = useAuth();
  const router = useRouter();

  const roleConfig =
    role === "bank-approver"
      ? {
          title: "Issuer Approver & Confirmation Desk",
          queue: "Pending approvals",
          queueHref: "/bank/pending-approvals",
          statuses: [
            "PENDING_APPROVER",
            "APPROVER_IN_REVIEW",
            "PENDING_ISSUANCE_CONFIRMATION",
            "ISSUER_APPROVED",
            "REGISTRY_EXCEPTION",
          ],
        }
      : role === "bank-checker"
        ? {
            title: "Issuer Checker Desk",
            queue: "Checker queue",
            queueHref: "/bank/pending-reviews",
            statuses: ["PENDING_CHECKER", "CHECKER_IN_REVIEW"],
          }
        : role === "bank-admin"
          ? {
              title: "Issuer Institution Administration",
              queue: "All guarantees",
              queueHref: "/bank/admin/guarantees",
              statuses: [
                "PENDING_MAKER",
                "MAKER_IN_REVIEW",
                "PENDING_CHECKER",
                "PENDING_APPROVER",
                "PENDING_ISSUANCE_CONFIRMATION",
              ],
            }
          : {
              title: "Issuer Maker Desk",
              queue: "Maker work queue",
              queueHref: "/bank/drafts",
              statuses: [
                "SUBMITTED",
                "ROUTED_TO_ISSUER",
                "PENDING_MAKER",
                "MAKER_IN_REVIEW",
                "RETURNED_TO_MAKER",
                "RETURNED_TO_APPLICANT",
              ],
            };

  const queue = applications.filter((item) => roleConfig.statuses.includes(item.status));

  const columns: DataColumn<Application>[] = [
    {
      key: "reference",
      header: "Application",
      render: (item) => (
        <div>
          <div className="flex items-center gap-2">
            <p className="font-mono text-xs font-semibold text-[#101828]">{item.reference}</p>
            <PriorityBadge priority={item.priority} />
          </div>
          <p className="mt-0.5 text-[11px] text-[#667085]">{item.type}</p>
        </div>
      ),
    },
    {
      key: "applicant",
      header: "Applicant / beneficiary",
      render: (item) => (
        <div>
          <p className="font-medium text-[#101828]">{item.applicant}</p>
          <p className="mt-0.5 max-w-60 truncate text-[11px] text-[#667085]">
            {item.beneficiary}
          </p>
        </div>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      render: (item) => (
        <span className="font-mono text-xs font-semibold text-[#101828] tabular-nums">
          {formatMoney(item.amount)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (item) => <StatusBadge status={item.status} />,
    },
  ];

  const routeFor = (item: Application) => {
    if (["PENDING_ISSUANCE_CONFIRMATION", "ISSUER_APPROVED", "REGISTRY_EXCEPTION", "APPROVED"].includes(item.status)) {
      return `/bank/applications/${item.id}/sign`;
    }
    if (["PENDING_APPROVER", "APPROVER_IN_REVIEW"].includes(item.status)) {
      return `/bank/applications/${item.id}/approver`;
    }
    if (["PENDING_CHECKER", "CHECKER_IN_REVIEW"].includes(item.status)) {
      return `/bank/applications/${item.id}/checker`;
    }
    return `/bank/applications/${item.id}/maker`;
  };

  const awaitingMakerCount = applications.filter((a) =>
    ["SUBMITTED", "ROUTED_TO_ISSUER", "PENDING_MAKER", "MAKER_IN_REVIEW", "RETURNED_TO_MAKER"].includes(a.status),
  ).length;
  const pendingCheckerCount = applications.filter((a) =>
    ["PENDING_CHECKER", "CHECKER_IN_REVIEW"].includes(a.status),
  ).length;
  const pendingCheckerValue = applications
    .filter((a) => ["PENDING_CHECKER", "CHECKER_IN_REVIEW"].includes(a.status))
    .reduce((sum, a) => sum + a.amount, 0);
  const pendingApprovalsAndConfCount = applications.filter((a) =>
    [
      "PENDING_APPROVER",
      "APPROVER_IN_REVIEW",
      "PENDING_ISSUANCE_CONFIRMATION",
      "ISSUER_APPROVED",
      "REGISTRY_EXCEPTION",
    ].includes(a.status),
  ).length;
  const activeGuaranteesCount = guarantees.filter((g) => g.status === "ACTIVE").length;
  const issuedExposure = dashboardReport?.issuedFaceValue ?? guarantees.reduce((s, g) => s + g.amount, 0);

  const trendData =
    dashboardReport?.monthlyTrend?.length
      ? dashboardReport.monthlyTrend.map((m) => ({ label: m.label, current: m.count, previous: 0 }))
      : [{ label: "Current", current: guarantees.length, previous: 0 }];

  const monthlyBars =
    dashboardReport?.monthlyTrend?.length
      ? dashboardReport.monthlyTrend.map((m) => ({ label: m.label, value: m.count }))
      : [{ label: "Current", value: guarantees.length }];

  const institutionTitle = myInstitution
    ? myInstitution.code && !myInstitution.legal_name.includes(`(${myInstitution.code})`)
      ? `${myInstitution.legal_name} (${myInstitution.code})`
      : myInstitution.legal_name
    : user?.organization
      ? user.institutionCode && !user.organization.includes(`(${user.institutionCode})`)
        ? `${user.organization} (${user.institutionCode})`
        : user.organization
      : currentUser.organization;

  const institutionSubtext =
    role === "bank-admin" ? "Institution Administration Portal" : roleConfig.title;
  const adminRoleLabel = BANK_ROLE_TITLES[role] ?? currentUser.title;

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-[#EAECF0] bg-white px-5 py-4 shadow-xs">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#D5E1EE] bg-[#EEF4FA] text-[#093566]">
              {myInstitution?.logo_url ? (
                <img
                  src={myInstitution.logo_url}
                  alt={institutionTitle}
                  className="size-full object-cover"
                />
              ) : (
                <Building2 className="size-6" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-[#07182C] sm:text-xl">
                  {institutionTitle}
                </h1>
                {myInstitution?.status ? <StatusBadge status={myInstitution.status} /> : null}
              </div>
              <p className="mt-0.5 text-xs font-medium text-[#475467]">
                {institutionSubtext}
                {myInstitution?.institution_type ? ` · ${myInstitution.institution_type.replaceAll("_", " ")}` : ""}
                {myInstitution?.registration_number ? ` · Reg #${myInstitution.registration_number}` : ""}
              </p>
              {myInstitution?.city || myInstitution?.contact_email ? (
                <p className="mt-1 text-[11.5px] text-[#667085]">
                  {[myInstitution.city, myInstitution.region, myInstitution.contact_email, myInstitution.contact_phone]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex flex-col items-start gap-2 rounded-lg border border-[#EAECF0] bg-[#F8FAFC] px-4 py-2.5 text-xs lg:items-end">
            <div className="flex items-center gap-2 text-[#101828]">
              <UserRound className="size-3.5 text-[#093566]" />
              <span>
                <span className="text-[#667085]">Logged in as:</span>{" "}
                <strong className="font-semibold">{user?.name ?? currentUser.name}</strong>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-[#475467]">
              <span>
                <span className="text-[#667085]">Role:</span>{" "}
                <strong className="font-semibold text-[#093566]">{adminRoleLabel}</strong>
              </span>
              {user?.branchName ? (
                <span>· Branch: {user.branchName}</span>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <DashboardToolbar
        title={role === "bank-admin" ? "Institution overview" : roleConfig.title}
        secondaryAction={
          <div className="flex items-center gap-2">
            <Link href="/bank/profile" className={buttonStyles("outline")}>
              Institution profile
            </Link>
            <Link href="/bank/registry" className={buttonStyles("outline")}>
              Registry
            </Link>
          </div>
        }
        primaryAction={
          <Link href={roleConfig.queueHref} className={buttonStyles("primary")}>
            <ListChecks className="size-4" />
            {roleConfig.queue}
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Maker queue"
          value={String(awaitingMakerCount)}
          helper={`${applications.length} total institutional apps`}
          icon={ListChecks}
          tone="navy"
        />
        <StatCard
          label="Checker queue"
          value={String(pendingCheckerCount)}
          helper={formatMoney(pendingCheckerValue, "ETB", true)}
          icon={ClipboardCheck}
          tone="amber"
        />
        <StatCard
          label="Approvals & confirmations"
          value={String(pendingApprovalsAndConfCount)}
          helper="Approver / issuance confirmation"
          icon={Stamp}
          tone="rose"
        />
        <StatCard
          label="Registered guarantees"
          value={String(activeGuaranteesCount)}
          helper={`${guarantees.length} total instruments`}
          icon={ShieldCheck}
          tone="teal"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(320px,0.85fr)]">
        <AnalyticsHeroCard
          title="Issued guarantee portfolio"
          heroValue={formatMoney(issuedExposure, "ETB", true)}
          delta={`${guarantees.length} registered`}
          deltaPositive
          deltaLabel="PostgreSQL registry"
          trendData={trendData}
          currentLabel="Issued count"
          previousLabel="Baseline"
          valueFormatter={(val) => `${val} instruments`}
          breakdownTitle="Guarantees by type"
          moreHref="/bank/reports"
          segments={
            (dashboardReport?.byType ?? []).slice(0, 3).map((t, i) => ({
              label: t.guaranteeType,
              value: String(t.count),
              color: i === 0 ? "#093566" : i === 1 ? "#22C55E" : "#F59E0B",
            }))
          }
        />

        <div className="grid gap-5">
          <ActivityBarCard title="Monthly issuance" data={monthlyBars} moreHref="/bank/reports" />
          <TargetGaugeCard
            title="Registry completion"
            percentage={
              applications.length
                ? Math.round((guarantees.length / applications.length) * 100)
                : 0
            }
            actionLabel="View queue"
            actionHref={roleConfig.queueHref}
          />
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(320px,0.85fr)]">
        <Card className="overflow-hidden">
          <CardHeader
            title={roleConfig.queue}
            action={
              <Link
                href={roleConfig.queueHref}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#093566] hover:underline"
              >
                View all <ArrowRight className="size-3.5" />
              </Link>
            }
          />
          <DataTable
            rows={(queue.length ? queue : applications).slice(0, 5)}
            columns={columns}
            getRowKey={(item) => item.id}
            onRowClick={(item) => router.push(routeFor(item))}
            compact
          />
        </Card>

        <Card className="overflow-hidden">
          <CardHeader title="Operational attention" />
          <div className="divide-y divide-[#F2F4F7]">
            <Link
              href="/bank/signatures"
              className="flex items-start gap-3 px-5 py-3.5 transition hover:bg-[#F9FAFB]"
            >
              <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#FEF3F2] text-[#B42318]">
                <FileClock className="size-4" />
              </div>
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-[#101828]">
                  Pending issuance confirmations
                </p>
                <p className="mt-0.5 text-[11.5px] text-[#667085]">
                  {
                    applications.filter((a) =>
                      ["PENDING_ISSUANCE_CONFIRMATION", "REGISTRY_EXCEPTION"].includes(a.status),
                    ).length
                  }{" "}
                  approved application(s) awaiting confirmation
                </p>
              </div>
            </Link>
            <Link
              href="/bank/claims"
              className="flex items-start gap-3 px-5 py-3.5 transition hover:bg-[#F9FAFB]"
            >
              <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#EEF4FA] text-[#093566]">
                <ReceiptText className="size-4" />
              </div>
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-[#101828]">Active claims</p>
                <p className="mt-0.5 text-[11.5px] text-[#667085]">
                  {claims.length} claim record(s) in database
                </p>
              </div>
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
