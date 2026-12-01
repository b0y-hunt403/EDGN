"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  FileEdit,
  FilePlus2,
  MessageSquareWarning,
  ReceiptText,
  ShieldCheck,
  Timer,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button, buttonStyles } from "@/components/ui/button";
import { StatCard } from "@/components/shared/stat-card";
import { DataTable, type DataColumn } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/ui/status-badge";
import { Timeline } from "@/components/shared/timeline";
import {
  ActivityBarCard,
  AnalyticsHeroCard,
  DashboardToolbar,
  TargetGaugeCard,
} from "@/components/shared/dashboard-widgets";
import { useDemo } from "@/store/demo-store";
import { useNewGuaranteeDrawer } from "@/store/drawer-store";
import { formatMoney } from "@/lib/utils";
import type { Guarantee } from "@/types";

export function ApplicantDashboard() {
  const { guarantees, applications, claims, disputes, dashboardReport } = useDemo();
  const { openNewGuarantee } = useNewGuaranteeDrawer();
  const router = useRouter();

  const active = guarantees.filter((item) => item.status === "ACTIVE");
  const pendingTasks = applications.filter((item) =>
    ["DRAFT", "RETURNED_TO_APPLICANT", "MORE_INFORMATION_REQUIRED"].includes(item.status),
  );
  const expiring = guarantees.filter((item) => item.status === "EXPIRING_SOON");

  const columns: DataColumn<Guarantee>[] = [
    {
      key: "reference",
      header: "Reference",
      render: (item) => (
        <div>
          <p className="font-mono text-xs font-semibold text-[#101828]">{item.reference}</p>
          <p className="mt-0.5 text-[11px] text-[#667085]">{item.bank}</p>
        </div>
      ),
    },
    {
      key: "beneficiary",
      header: "Beneficiary",
      render: (item) => (
        <div>
          <p className="font-medium text-[#101828]">{item.beneficiary}</p>
          <p className="mt-0.5 text-[11px] text-[#667085]">{item.contractReference}</p>
        </div>
      ),
    },
    {
      key: "type",
      header: "Type",
      render: (item) => <span className="text-[#475467]">{item.type}</span>,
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
    {
      key: "expiry",
      header: "Expiry",
      render: (item) => (
        <span className="text-xs text-[#667085] tabular-nums">{item.expiryDate}</span>
      ),
    },
  ];

  const totalExposure =
    dashboardReport?.totalActiveExposure ?? active.reduce((sum, item) => sum + item.amount, 0);
  const performanceCount = guarantees.filter((g) =>
    g.type.toLowerCase().includes("performance"),
  ).length;
  const advanceCount = guarantees.filter((g) =>
    g.type.toLowerCase().includes("advance"),
  ).length;
  const otherCount = Math.max(0, guarantees.length - performanceCount - advanceCount);
  const approvalRate = guarantees.length
    ? Math.round((active.length / guarantees.length) * 100)
    : 0;

  const trendData =
    dashboardReport?.monthlyTrend?.length
      ? dashboardReport.monthlyTrend.map((m) => ({
          label: m.label,
          current: Math.round((m.amount / 1_000_000) * 10) / 10,
          previous: 0,
        }))
      : [{ label: "Current", current: Math.round((totalExposure / 1_000_000) * 10) / 10, previous: 0 }];

  const weeklyData =
    dashboardReport?.weeklyActivity?.length
      ? dashboardReport.weeklyActivity
      : [{ label: "Today", value: applications.length + guarantees.length }];

  const latestTimeline =
    applications[0]?.timeline.slice(0, 3) ?? guarantees[0]?.timeline.slice(0, 3) ?? [];

  return (
    <div className="space-y-5">
      <DashboardToolbar
        title="Dashboard"
        secondaryAction={
          <Link href="/applicant/applications" className={buttonStyles("outline")}>
            Applications
          </Link>
        }
        primaryAction={
          <Button onClick={openNewGuarantee}>
            <FilePlus2 className="size-4" />
            New guarantee
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Active guarantees"
          value={String(active.length)}
          helper={`${guarantees.length} registered instruments`}
          icon={ShieldCheck}
          tone="navy"
        />
        <StatCard
          label="Action required"
          value={String(pendingTasks.length)}
          change={pendingTasks.length > 0 ? `${pendingTasks.length} open` : "Clear"}
          trend={pendingTasks.length > 0 ? "down" : "up"}
          helper={`${applications.length} total applications`}
          icon={FileEdit}
          tone="amber"
        />
        <StatCard
          label="Expiring soon"
          value={String(expiring.length)}
          helper="Within 30 days"
          icon={Timer}
          tone="rose"
        />
        <StatCard
          label="Active exposure"
          value={formatMoney(totalExposure, "ETB", true)}
          helper="Live PostgreSQL total"
          icon={ReceiptText}
          tone="teal"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(320px,0.85fr)]">
        <AnalyticsHeroCard
          title="Portfolio exposure"
          heroValue={formatMoney(totalExposure, "ETB", true)}
          delta={`${guarantees.length} active`}
          deltaPositive
          deltaLabel="live registry"
          trendData={trendData}
          currentLabel="Exposure (ETB M)"
          previousLabel="Baseline"
          valueFormatter={(val) => `ETB ${val}M`}
          breakdownTitle="Guarantee mix"
          moreHref="/applicant/guarantees"
          segments={[
            { label: "Performance", value: String(performanceCount), color: "#093566" },
            { label: "Advance payment", value: String(advanceCount), color: "#22C55E" },
            { label: "Bid & other", value: String(otherCount), color: "#F59E0B" },
          ]}
        />

        <div className="grid gap-5">
          <ActivityBarCard
            title="Weekly activity"
            data={weeklyData}
            moreHref="/applicant/requests"
          />
          <TargetGaugeCard
            title="Active portfolio rate"
            percentage={approvalRate}
            subtitle="Active vs. total registered instruments"
            actionLabel="View registry"
            actionHref="/applicant/guarantees"
          />
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(320px,0.85fr)]">
        <Card className="overflow-hidden">
          <CardHeader
            title="Guarantee portfolio"
            action={
              <Link
                href="/applicant/guarantees"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#093566] hover:underline"
              >
                View all
                <ArrowRight className="size-3.5" />
              </Link>
            }
          />
          <DataTable
            rows={guarantees.slice(0, 5)}
            columns={columns}
            getRowKey={(item) => item.id}
            onRowClick={(item) => router.push("/applicant/guarantees/" + item.id)}
            compact
          />
        </Card>

        <div className="grid gap-5">
          <Card className="overflow-hidden">
            <CardHeader title="Tasks requiring attention" />
            <div className="divide-y divide-[#F2F4F7]">
              {pendingTasks.slice(0, 2).map((task) => (
                <Link
                  key={task.id}
                  href={`/applicant/applications/${task.id}`}
                  className="flex items-start gap-3 px-5 py-3.5 transition hover:bg-[#F9FAFB]"
                >
                  <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#FFFAEB] text-[#B54708]">
                    <FileEdit className="size-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-[#101828]">
                      {task.status === "DRAFT"
                        ? "Complete & submit draft"
                        : "Respond to issuer information request"}
                    </p>
                    <p className="mt-0.5 text-[11.5px] text-[#667085]">
                      {task.reference} · {task.bank}
                    </p>
                  </div>
                </Link>
              ))}
              {claims.length > 0 ? (
                <Link
                  href="/applicant/claims"
                  className="flex items-start gap-3 px-5 py-3.5 transition hover:bg-[#F9FAFB]"
                >
                  <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#FEF3F2] text-[#B42318]">
                    <MessageSquareWarning className="size-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-[#101828]">
                      Active claim notification
                    </p>
                    <p className="mt-0.5 text-[11.5px] text-[#667085]">
                      {claims[0].reference} · {claims[0].status}
                    </p>
                  </div>
                </Link>
              ) : null}
              {disputes.length > 0 ? (
                <Link
                  href="/applicant/disputes"
                  className="flex items-start gap-3 px-5 py-3.5 transition hover:bg-[#F9FAFB]"
                >
                  <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#F2F4F7] text-[#475467]">
                    <AlertTriangle className="size-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-[#101828]">
                      Open dispute case
                    </p>
                    <p className="mt-0.5 text-[11.5px] text-[#667085]">
                      {disputes[0].caseNumber} · {disputes[0].status}
                    </p>
                  </div>
                </Link>
              ) : null}
              {pendingTasks.length === 0 && claims.length === 0 && disputes.length === 0 ? (
                <div className="px-5 py-6 text-center text-xs text-[#667085]">
                  No pending applicant actions right now.
                </div>
              ) : null}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Latest activity"
              action={<Bell className="size-4 text-[#98A2B3]" />}
            />
            <CardContent>
              <Timeline events={latestTimeline} compact />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
