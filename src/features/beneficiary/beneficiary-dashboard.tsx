"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  FileWarning,
  QrCode,
  ReceiptText,
  ShieldCheck,
} from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { buttonStyles } from "@/components/ui/button";
import { StatCard } from "@/components/shared/stat-card";
import { DataTable, type DataColumn } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  ActivityBarCard,
  AnalyticsHeroCard,
  DashboardToolbar,
  TargetGaugeCard,
} from "@/components/shared/dashboard-widgets";
import { EmptyState } from "@/components/shared/states";
import { useDemo } from "@/store/demo-store";
import { formatMoney } from "@/lib/utils";
import type { Guarantee } from "@/types";

export function BeneficiaryDashboard() {
  const { guarantees, claims, disputes, dashboardReport, currentUser } = useDemo();
  const router = useRouter();
  const received = guarantees.filter(
    (item) =>
      !currentUser.organization ||
      item.beneficiary.toLowerCase() === currentUser.organization.toLowerCase(),
  );
  const effectiveList = received.length > 0 ? received : guarantees;
  const totalAmount = effectiveList.reduce((sum, item) => sum + item.amount, 0);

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
      key: "applicant",
      header: "Applicant",
      render: (item) => (
        <div>
          <p className="font-medium text-[#101828]">{item.applicant}</p>
          <p className="mt-0.5 text-[11px] text-[#667085]">{item.type}</p>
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
      render: (item) => (
        <div className="flex flex-col gap-1">
          <StatusBadge status={item.status} />
          {!item.receiptAcknowledgedAt ? (
            <span className="text-[10px] font-semibold text-amber-700">Receipt pending</span>
          ) : !item.termsAcceptedAt ? (
            <span className="text-[10px] font-semibold text-blue-700">Terms acceptance pending</span>
          ) : null}
        </div>
      ),
    },
    {
      key: "expiry",
      header: "Expiry",
      render: (item) => (
        <span className="text-xs text-[#667085] tabular-nums">{item.expiryDate}</span>
      ),
    },
  ];

  const activeCount = effectiveList.filter((item) => item.status === "ACTIVE").length;
  const expiringCount = effectiveList.filter((item) => item.status === "EXPIRING_SOON").length;
  const unacknowledged = effectiveList.filter((item) => !item.receiptAcknowledgedAt);
  const scopedClaims = claims;
  const scopedDisputes = disputes;

  const trendData =
    dashboardReport?.monthlyTrend && dashboardReport.monthlyTrend.length > 0
      ? dashboardReport.monthlyTrend.map((pt) => ({
          label: pt.label,
          current: Math.round((pt.amount / 1_000_000) * 100) / 100,
          previous: 0,
        }))
      : [{ label: "Current", current: Math.round((totalAmount / 1_000_000) * 100) / 100, previous: 0 }];

  const weeklyBars =
    dashboardReport?.weeklyActivity && dashboardReport.weeklyActivity.length > 0
      ? dashboardReport.weeklyActivity.map((w) => ({
          label: w.label,
          value: w.value,
          highlight: true,
        }))
      : [{ label: "Today", value: dashboardReport?.verifiedChecksCount ?? 0, highlight: true }];

  const pendingReceipts = unacknowledged.length;
  const ackRate = effectiveList.length
    ? Math.round(((effectiveList.length - pendingReceipts) / effectiveList.length) * 100)
    : 100;

  return (
    <div className="space-y-5">
      <DashboardToolbar
        title="Dashboard"
        secondaryAction={
          <Link href="/beneficiary/guarantees" className={buttonStyles("outline")}>
            Registry
          </Link>
        }
        primaryAction={
          <Link href="/verify" className={buttonStyles("primary")}>
            <QrCode className="size-4" />
            Verify guarantee
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Active guarantees"
          value={String(activeCount)}
          helper={`${effectiveList.length} total delivered`}
          icon={ShieldCheck}
          tone="teal"
        />
        <StatCard
          label="Covered amount"
          value={formatMoney(totalAmount, "ETB", true)}
          helper="Across delivered instruments"
          icon={ReceiptText}
          tone="navy"
        />
        <StatCard
          label="Pending acknowledgement"
          value={String(pendingReceipts)}
          helper={`${expiringCount} expiring soon`}
          icon={CalendarClock}
          tone="amber"
        />
        <StatCard
          label="Open claims & disputes"
          value={String(scopedClaims.length + scopedDisputes.length)}
          helper={`${scopedClaims.length} claims · ${scopedDisputes.length} disputes`}
          icon={FileWarning}
          tone="rose"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(320px,0.85fr)]">
        <AnalyticsHeroCard
          title="Covered guarantee value"
          heroValue={formatMoney(totalAmount, "ETB", true)}
          delta={`${activeCount} active`}
          deltaPositive
          deltaLabel="verified in registry"
          trendData={trendData}
          currentLabel="Current period"
          previousLabel="Baseline"
          valueFormatter={(val) => `ETB ${val}M`}
          breakdownTitle="Coverage status"
          moreHref="/beneficiary/guarantees"
          segments={[
            { label: "Active instruments", value: String(activeCount), color: "#093566" },
            { label: "Expiring soon", value: String(expiringCount), color: "#22C55E" },
            {
              label: "Claims & disputes",
              value: String(scopedClaims.length + scopedDisputes.length),
              color: "#F59E0B",
            },
          ]}
        />

        <div className="grid gap-5">
          <ActivityBarCard
            title="Verification & activity"
            data={weeklyBars}
            moreHref="/verify"
          />
          <TargetGaugeCard
            title="Receipt acknowledgement rate"
            percentage={ackRate}
            subtitle={`${dashboardReport?.verifiedChecksCount ?? 0} QR/registry verifications logged`}
            actionLabel="Open guarantees"
            actionHref="/beneficiary/guarantees"
          />
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(320px,0.85fr)]">
        <Card className="overflow-hidden">
          <CardHeader
            title="Delivered guarantees"
            action={
              <Link
                href="/beneficiary/guarantees"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#093566] hover:underline"
              >
                View registry <ArrowRight className="size-3.5" />
              </Link>
            }
          />
          <DataTable
            rows={effectiveList}
            columns={columns}
            getRowKey={(item) => item.id}
            onRowClick={(item) => router.push("/beneficiary/guarantees/" + item.id)}
            empty={<EmptyState title="No delivered guarantees" description="Registered guarantees delivered to your institution will appear here." />}
            compact
          />
        </Card>

        <Card className="overflow-hidden">
          <CardHeader title="Priority actions" />
          <div className="divide-y divide-[#F2F4F7]">
            {unacknowledged.slice(0, 2).map((g) => (
              <Link
                key={g.id}
                href={`/beneficiary/guarantees/${g.id}`}
                className="flex items-start gap-3 px-5 py-4 transition hover:bg-[#F9FAFB]"
              >
                <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#FFFAEB] text-[#B54708]">
                  <CheckCircle2 className="size-4" />
                </div>
                <div>
                  <p className="text-[13px] font-medium text-[#101828]">
                    Acknowledge receipt · {g.reference}
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-[#667085]">
                    {g.applicant} · {formatMoney(g.amount)}
                  </p>
                </div>
              </Link>
            ))}
            {scopedClaims.slice(0, 2).map((c) => (
              <Link
                key={c.id}
                href={`/beneficiary/claims/${c.id}`}
                className="flex items-start gap-3 px-5 py-4 transition hover:bg-[#F9FAFB]"
              >
                <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#FEF3F2] text-[#B42318]">
                  <FileWarning className="size-4" />
                </div>
                <div>
                  <p className="text-[13px] font-medium text-[#101828]">
                    Claim {c.reference} ({c.status})
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-[#667085]">
                    {c.guaranteeReference} · {formatMoney(c.amount)}
                  </p>
                </div>
              </Link>
            ))}
            {unacknowledged.length === 0 && scopedClaims.length === 0 ? (
              <p className="px-5 py-6 text-xs text-slate-500">
                All delivered guarantees are acknowledged and no open claim actions require attention.
              </p>
            ) : null}
          </div>
        </Card>
      </div>
    </div>
  );
}
