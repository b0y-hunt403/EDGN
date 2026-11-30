"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarClock,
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
import { portfolioTrendSeries, weeklyActivity } from "@/mocks/dashboard";
import { useDemo } from "@/store/demo-store";
import { formatMoney } from "@/lib/utils";
import type { Guarantee } from "@/types";

export function BeneficiaryDashboard() {
  const { guarantees, claims, disputes, currentUser } = useDemo();
  const router = useRouter();
  const received = guarantees.filter(
    (item) => item.beneficiary === currentUser.organization,
  );
  const totalAmount = received.reduce((sum, item) => sum + item.amount, 0);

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

  const activeCount = received.filter((item) => item.status === "ACTIVE").length;
  const expiringCount = received.filter((item) => item.status === "EXPIRING_SOON").length;
  const scopedClaims = claims.filter((c) => c.beneficiary === currentUser.organization);
  const scopedDisputes = disputes.filter((d) => d.beneficiary === currentUser.organization);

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
          change="9.5%"
          trend="up"
          helper={`${received.length} total received`}
          icon={ShieldCheck}
          tone="teal"
        />
        <StatCard
          label="Covered amount"
          value={formatMoney(totalAmount, "ETB", true)}
          change="11.2%"
          trend="up"
          helper="Across received instruments"
          icon={ReceiptText}
          tone="navy"
        />
        <StatCard
          label="Expiring in 30 days"
          value={String(expiringCount)}
          helper="Review extension needs"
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
          delta="11.2%"
          deltaPositive
          deltaLabel="vs. last period"
          trendData={portfolioTrendSeries}
          currentLabel="This month"
          previousLabel="Last month"
          valueFormatter={(val) => `ETB ${val}M`}
          breakdownTitle="Coverage status"
          moreHref="/beneficiary/guarantees"
          segments={[
            {
              label: "Active instruments",
              value: String(activeCount),
              color: "#093566",
            },
            {
              label: "Expiring soon",
              value: String(expiringCount),
              color: "#22C55E",
            },
            {
              label: "Claims & disputes",
              value: String(scopedClaims.length + scopedDisputes.length),
              color: "#F59E0B",
            },
          ]}
        />

        <div className="grid gap-5">
          <ActivityBarCard
            title="Weekly QR verifications"
            data={weeklyActivity}
            moreHref="/verify"
          />
          <TargetGaugeCard
            title="Registry authenticity"
            percentage={100}
            subtitle="184 QR checks matched signed records"
            actionLabel="Show details"
            actionHref="/beneficiary/guarantees"
          />
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(320px,0.85fr)]">
        <Card className="overflow-hidden">
          <CardHeader
            title="Recently received guarantees"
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
            rows={received}
            columns={columns}
            getRowKey={(item) => item.id}
            onRowClick={(item) =>
              router.push("/beneficiary/guarantees/" + item.id)
            }
            compact
          />
        </Card>

        <Card className="overflow-hidden">
          <CardHeader title="Priority actions" />
          <div className="divide-y divide-[#F2F4F7]">
            <Link
              href="/beneficiary/claims"
              className="flex items-start gap-3 px-5 py-4 transition hover:bg-[#F9FAFB]"
            >
              <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#FEF3F2] text-[#B42318]">
                <FileWarning className="size-4" />
              </div>
              <div>
                <p className="text-[13px] font-medium text-[#101828]">
                  Claim response due
                </p>
                <p className="mt-0.5 text-[11.5px] text-[#667085]">
                  CLM-2026-00184 · bank review closes 04 Sep
                </p>
              </div>
            </Link>
            <Link
              href="/beneficiary/extensions"
              className="flex items-start gap-3 px-5 py-4 transition hover:bg-[#F9FAFB]"
            >
              <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#FFFAEB] text-[#B54708]">
                <CalendarClock className="size-4" />
              </div>
              <div>
                <p className="text-[13px] font-medium text-[#101828]">
                  Extension decision
                </p>
                <p className="mt-0.5 text-[11.5px] text-[#667085]">
                  EDGN-2026-004867 expires in 8 days
                </p>
              </div>
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
