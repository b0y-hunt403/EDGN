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
import { portfolioTrendSeries, weeklyActivity } from "@/mocks/dashboard";
import { useDemo } from "@/store/demo-store";
import { useNewGuaranteeDrawer } from "@/store/drawer-store";
import { formatMoney } from "@/lib/utils";
import type { Guarantee } from "@/types";

export function ApplicantDashboard() {
  const { currentUser, guarantees, applications, claims, disputes } =
    useDemo();
  const { openNewGuarantee } = useNewGuaranteeDrawer();
  const router = useRouter();
  const applicantGuarantees = guarantees.filter(
    (item) => item.applicant === currentUser.organization,
  );
  const applicantApplications = applications.filter(
    (item) => item.applicant === currentUser.organization,
  );
  const active = applicantGuarantees.filter((item) => item.status === "ACTIVE");
  const pendingTasks = applicantApplications.filter((item) =>
    ["DRAFT", "MORE_INFORMATION_REQUIRED"].includes(item.status),
  );
  const expiring = applicantGuarantees.filter(
    (item) => item.status === "EXPIRING_SOON",
  );

  const columns: DataColumn<Guarantee>[] = [
    {
      key: "reference",
      header: "Reference",
      render: (item) => (
        <div>
          <p className="font-mono text-xs font-semibold text-[#101828]">
            {item.reference}
          </p>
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
          <p className="mt-0.5 text-[11px] text-[#667085]">
            {item.contractReference}
          </p>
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

  const totalExposure = active.reduce((sum, item) => sum + item.amount, 0);
  const performanceCount = applicantGuarantees.filter((g) =>
    g.type.toLowerCase().includes("performance"),
  ).length;
  const advanceCount = applicantGuarantees.filter((g) =>
    g.type.toLowerCase().includes("advance"),
  ).length;
  const otherCount = Math.max(
    0,
    applicantGuarantees.length - performanceCount - advanceCount,
  );
  const approvalRate = applicantGuarantees.length
    ? Math.round((active.length / applicantGuarantees.length) * 100)
    : 82;

  const latestTimeline =
    applicantGuarantees[0]?.timeline.slice(0, 3) ??
    applicantApplications[0]?.timeline.slice(0, 3) ??
    [];

  return (
    <div className="space-y-5">
      <DashboardToolbar
        title="Dashboard"
        secondaryAction={
          <Link href="/applicant/guarantees" className={buttonStyles("outline")}>
            Registry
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
          change="12.4%"
          trend="up"
          helper={`${applicantGuarantees.length} total instruments`}
          icon={ShieldCheck}
          tone="navy"
        />
        <StatCard
          label="Pending tasks"
          value={String(pendingTasks.length)}
          change={pendingTasks.length > 0 ? `${pendingTasks.length} open` : "Clear"}
          trend={pendingTasks.length > 0 ? "down" : "up"}
          helper={`${applicantApplications.length} submitted applications`}
          icon={FileEdit}
          tone="amber"
        />
        <StatCard
          label="Expiring in 30 days"
          value={String(expiring.length)}
          helper="Review extension needs"
          icon={Timer}
          tone="rose"
        />
        <StatCard
          label="Active exposure"
          value={formatMoney(totalExposure, "ETB", true)}
          change="8.2%"
          trend="up"
          helper="Within approved threshold"
          icon={ReceiptText}
          tone="teal"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(320px,0.85fr)]">
        <AnalyticsHeroCard
          title="Portfolio exposure"
          heroValue={formatMoney(totalExposure, "ETB", true)}
          delta="14.2%"
          deltaPositive
          deltaLabel="vs. last period"
          trendData={portfolioTrendSeries}
          currentLabel="This month"
          previousLabel="Last month"
          valueFormatter={(val) => `ETB ${val}M`}
          breakdownTitle="Guarantee mix"
          moreHref="/applicant/guarantees"
          segments={[
            {
              label: "Performance",
              value: String(performanceCount),
              color: "#093566",
            },
            {
              label: "Advance payment",
              value: String(advanceCount),
              color: "#22C55E",
            },
            {
              label: "Bid & other",
              value: String(otherCount),
              color: "#F59E0B",
            },
          ]}
        />

        <div className="grid gap-5">
          <ActivityBarCard
            title="Weekly activity"
            data={weeklyActivity}
            moreHref="/applicant/requests"
          />
          <TargetGaugeCard
            title="Active portfolio rate"
            percentage={approvalRate}
            subtitle="Active vs. total issued instruments"
            actionLabel="Show details"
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
            rows={applicantGuarantees.slice(0, 5)}
            columns={columns}
            getRowKey={(item) => item.id}
            onRowClick={(item) =>
              router.push("/applicant/guarantees/" + item.id)
            }
            compact
          />
        </Card>

        <div className="grid gap-5">
          <Card className="overflow-hidden">
            <CardHeader title="Tasks requiring attention" />
            <div className="divide-y divide-[#F2F4F7]">
              <button
                type="button"
                onClick={openNewGuarantee}
                className="flex w-full items-start gap-3 px-5 py-3.5 text-left transition hover:bg-[#F9FAFB]"
              >
                <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#FFFAEB] text-[#B54708]">
                  <FileEdit className="size-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-[#101828]">
                    Complete performance guarantee draft
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-[#667085]">
                    APP-2026-00942 · bank selection remains
                  </p>
                </div>
              </button>
              <Link
                href="/applicant/claims"
                className="flex items-start gap-3 px-5 py-3.5 transition hover:bg-[#F9FAFB]"
              >
                <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#FEF3F2] text-[#B42318]">
                  <MessageSquareWarning className="size-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-[#101828]">
                    Respond to claim review
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-[#667085]">
                    {claims[0]?.id ?? "CLM-2026-00184"} · response due 4 Sep
                  </p>
                </div>
              </Link>
              <Link
                href="/applicant/disputes"
                className="flex items-start gap-3 px-5 py-3.5 transition hover:bg-[#F9FAFB]"
              >
                <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#F2F4F7] text-[#475467]">
                  <AlertTriangle className="size-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-[#101828]">
                    Court information request
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-[#667085]">
                    {disputes[0]?.caseNumber ?? "Active dispute"} · response requested
                  </p>
                </div>
              </Link>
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
