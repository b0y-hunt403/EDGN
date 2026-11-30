"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BriefcaseBusiness,
  CalendarClock,
  FileQuestion,
  Gavel,
  Scale,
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
import { issuanceTrendSeries, weeklyActivity } from "@/mocks/dashboard";
import { useDemo } from "@/store/demo-store";
import type { CourtCase } from "@/types";

export function CourtDashboard() {
  const { courtCases } = useDemo();
  const router = useRouter();
  const columns: DataColumn<CourtCase>[] = [
    {
      key: "case",
      header: "Court case",
      render: (item) => (
        <div>
          <p className="font-mono text-xs font-semibold text-[#101828]">{item.courtCaseNumber}</p>
          <p className="mt-0.5 text-[11px] text-[#667085]">{item.edgnDisputeId}</p>
        </div>
      ),
    },
    {
      key: "parties",
      header: "Parties",
      render: (item) => (
        <div>
          <p className="font-medium text-[#101828]">{item.applicant}</p>
          <p className="mt-0.5 max-w-64 truncate text-[11px] text-[#667085]">
            v. {item.beneficiary}
          </p>
        </div>
      ),
    },
    {
      key: "guarantee",
      header: "Guarantee",
      render: (item) => (
        <div>
          <p className="font-mono text-xs text-[#344054]">{item.guaranteeReference}</p>
          <p className="mt-0.5 text-[11px] text-[#667085]">{item.bank}</p>
        </div>
      ),
    },
    { key: "status", header: "Status", render: (item) => <StatusBadge status={item.status} /> },
    {
      key: "hearing",
      header: "Next hearing",
      render: (item) => <span className="text-xs text-[#667085]">{item.nextHearing}</span>,
    },
  ];

  return (
    <div className="space-y-5">
      <DashboardToolbar
        title="Dashboard"
        secondaryAction={
          <span className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#EAECF0] bg-white px-3 text-[12px] font-medium text-[#344054]">
            <Scale className="size-3.5 text-[#093566]" />
            Judicial portal
          </span>
        }
        primaryAction={
          <Link href="/court/cases" className={buttonStyles("primary")}>
            All cases
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Active cases"
          value="18"
          change="4 new"
          trend="up"
          helper="Commercial bench referrals"
          icon={BriefcaseBusiness}
          tone="violet"
        />
        <StatCard
          label="Pending information"
          value="6"
          helper="2 responses due today"
          icon={FileQuestion}
          tone="amber"
        />
        <StatCard
          label="Hearings this week"
          value="9"
          helper="Next at 14:00"
          icon={CalendarClock}
          tone="navy"
        />
        <StatCard
          label="Decisions issued MTD"
          value="12"
          change="100%"
          trend="up"
          helper="All authenticated"
          icon={Gavel}
          tone="teal"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(320px,0.85fr)]">
        <AnalyticsHeroCard
          title="Case & evidence throughput"
          heroValue={`${courtCases.length} active`}
          delta="10.4%"
          deltaPositive
          deltaLabel="vs. last month"
          trendData={issuanceTrendSeries}
          currentLabel="This month"
          previousLabel="Last month"
          valueFormatter={(val) => `${val} filings`}
          breakdownTitle="Case activity"
          moreHref="/court/cases"
          segments={[
            { label: "Active referrals", value: "18", color: "#093566" },
            { label: "Evidence verified", value: "184", color: "#22C55E" },
            { label: "Pending info", value: "6", color: "#F59E0B" },
          ]}
        />

        <div className="grid gap-5">
          <ActivityBarCard title="Weekly hearings & filings" data={weeklyActivity} />
          <TargetGaugeCard
            title="Evidence integrity"
            percentage={98}
            subtitle="184 artifacts verified in 24h"
            actionLabel="Show details"
            actionHref="/court/cases"
          />
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(320px,0.85fr)]">
        <Card className="overflow-hidden">
          <CardHeader title="Priority case queue" />
          <DataTable
            rows={courtCases}
            columns={columns}
            getRowKey={(item) => item.id}
            onRowClick={(item) => router.push("/court/cases/" + item.id)}
            compact
          />
        </Card>

        <Card className="overflow-hidden">
          <CardHeader title="Today's schedule" />
          <div className="divide-y divide-[#F2F4F7]">
            {[
              ["09:30", "Case management conference", "FFIC-CIV-2026-01842"],
              ["11:00", "Evidence review", "FFIC-CIV-2026-01836"],
              ["14:00", "Judicial hearing", "FFIC-CIV-2026-01819"],
            ].map(([time, title, caseNumber]) => (
              <div key={time} className="flex items-start gap-3 px-5 py-4">
                <span className="rounded-md bg-[#EEF4FA] px-2 py-1 font-mono text-xs font-semibold text-[#093566]">
                  {time}
                </span>
                <div>
                  <p className="text-[13px] font-medium text-[#101828]">{title}</p>
                  <p className="mt-0.5 text-[11.5px] text-[#667085]">{caseNumber}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
