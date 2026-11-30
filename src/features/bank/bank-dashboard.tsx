"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CircleDollarSign,
  ClipboardCheck,
  FileClock,
  ListChecks,
  ReceiptText,
  ShieldCheck,
  Stamp,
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
import {
  issuanceTrendSeries,
  monthlyIssuance,
} from "@/mocks/dashboard";
import { useDemo } from "@/store/demo-store";
import { formatMoney } from "@/lib/utils";
import type { Application } from "@/types";

export function BankDashboard() {
  const { role, applications, guarantees, claims } = useDemo();
  const router = useRouter();
  const roleConfig =
    role === "bank-approver"
      ? {
          title: "Dashboard",
          queue: "Signature queue",
          queueHref: "/bank/signatures",
          statuses: ["APPROVED", "PENDING_SIGNATURE"],
        }
      : role === "bank-checker"
        ? {
            title: "Dashboard",
            queue: "Approval queue",
            queueHref: "/bank/pending-reviews",
            statuses: ["PENDING_CHECKER"],
          }
        : role === "bank-admin"
          ? {
              title: "Dashboard",
              queue: "All guarantees",
              queueHref: "/bank/admin/guarantees",
              statuses: ["SUBMITTED", "UNDER_REVIEW", "MORE_INFORMATION_REQUIRED"],
            }
          : {
              title: "Dashboard",
              queue: "Open work queue",
              queueHref: "/bank/my-guarantees",
              statuses: ["SUBMITTED", "UNDER_REVIEW", "MORE_INFORMATION_REQUIRED"],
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
    {
      key: "sla",
      header: "SLA",
      render: (item) => (
        <span
          className={
            "text-xs font-semibold tabular-nums " +
            (item.sla.startsWith("00") || item.sla.startsWith("01")
              ? "text-[#B42318]"
              : "text-[#475467]")
          }
        >
          {item.sla}
        </span>
      ),
    },
  ];

  const routeFor = (item: Application) =>
    role === "bank-checker"
      ? "/bank/applications/" + item.id + "/checker"
      : role === "bank-approver"
        ? "/bank/applications/" + item.id + "/sign"
        : "/bank/applications/" + item.id + "/maker";

  const awaitingReviewCount = applications.filter((a) =>
    ["SUBMITTED", "UNDER_REVIEW", "MORE_INFORMATION_REQUIRED"].includes(a.status),
  ).length;
  const pendingCheckerCount = applications.filter(
    (a) => a.status === "PENDING_CHECKER",
  ).length;
  const pendingCheckerValue = applications
    .filter((a) => a.status === "PENDING_CHECKER")
    .reduce((sum, a) => sum + a.amount, 0);
  const pendingSignaturesCount = applications.filter((a) =>
    ["PENDING_APPROVER", "APPROVED", "PENDING_SIGNATURE"].includes(a.status),
  ).length;
  const activeGuaranteesCount = guarantees.filter((g) => g.status === "ACTIVE").length;

  return (
    <div className="space-y-5">
      <DashboardToolbar
        title={roleConfig.title}
        secondaryAction={
          <Link href="/bank/registry" className={buttonStyles("outline")}>
            Registry
          </Link>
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
          label="Awaiting review"
          value={String(awaitingReviewCount)}
          change="14.1%"
          trend="up"
          helper={`${applications.length} total applications`}
          icon={ListChecks}
          tone="navy"
        />
        <StatCard
          label="Pending checker"
          value={String(pendingCheckerCount)}
          helper={formatMoney(pendingCheckerValue, "ETB", true) + " total"}
          icon={ClipboardCheck}
          tone="amber"
        />
        <StatCard
          label="Pending signatures"
          value={String(pendingSignaturesCount)}
          change={pendingSignaturesCount > 0 ? "SLA active" : "Clear"}
          trend={pendingSignaturesCount > 0 ? "down" : "up"}
          helper="Awaiting authorized signatory"
          icon={Stamp}
          tone="rose"
        />
        <StatCard
          label="Active guarantees"
          value={String(activeGuaranteesCount)}
          change="6.8%"
          trend="up"
          helper={`${guarantees.length} registry records`}
          icon={ShieldCheck}
          tone="teal"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(320px,0.85fr)]">
        <AnalyticsHeroCard
          title="Issued portfolio exposure"
          heroValue="ETB 2.86B"
          delta="18.4%"
          deltaPositive
          deltaLabel="vs. last month"
          trendData={issuanceTrendSeries}
          currentLabel="This month"
          previousLabel="Last month"
          valueFormatter={(val) => `${val} instruments`}
          breakdownTitle="Exposure by guarantee type"
          moreHref="/bank/reports"
          segments={[
            { label: "Performance", value: "38%", color: "#093566" },
            { label: "Advance payment", value: "25%", color: "#22C55E" },
            { label: "Payment & bid", value: "37%", color: "#F59E0B" },
          ]}
        />

        <div className="grid gap-5">
          <ActivityBarCard
            title="Monthly issuance"
            data={monthlyIssuance}
            moreHref="/bank/reports"
          />
          <TargetGaugeCard
            title="SLA compliance rate"
            percentage={92}
            subtitle="On track for 95% target"
            actionLabel="Show details"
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
            {[
              {
                title: "Signature SLA approaching",
                detail: "APP-2026-00937 · 48 minutes remaining",
                icon: FileClock,
                tone: "bg-[#FEF3F2] text-[#B42318]",
              },
              {
                title: "Collateral response pending",
                detail: "3 requests awaiting core confirmation",
                icon: CircleDollarSign,
                tone: "bg-[#FFFAEB] text-[#B54708]",
              },
              {
                title: "Claims awaiting decision",
                detail: claims.length + " active claim records",
                icon: ReceiptText,
                tone: "bg-[#EEF4FA] text-[#093566]",
              },
              {
                title: "Adapter latency alert",
                detail: "Bank of Abyssinia · 1.4 s",
                icon: AlertTriangle,
                tone: "bg-[#F4F3FF] text-[#6941C6]",
              },
            ].map((item) => (
              <div key={item.title} className="flex items-start gap-3 px-5 py-3.5">
                <div className={"flex size-8 shrink-0 items-center justify-center rounded-lg " + item.tone}>
                  <item.icon className="size-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-[#101828]">{item.title}</p>
                  <p className="mt-0.5 text-[11.5px] text-[#667085]">{item.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
