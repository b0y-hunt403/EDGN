"use client";

import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Building2,
  Check,
  Landmark,
  LockKeyhole,
  Network,
  ScrollText,
  ServerCog,
  ShieldCheck,
} from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { buttonStyles } from "@/components/ui/button";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  ActivityBarCard,
  AnalyticsHeroCard,
  DashboardToolbar,
  TargetGaugeCard,
} from "@/components/shared/dashboard-widgets";
import { useDemo } from "@/store/demo-store";
import { formatMoney } from "@/lib/utils";

export function AdminDashboard() {
  const {
    organizations,
    liveInstitutions,
    banks,
    guarantees,
    applications,
    integrations,
    auditLogs,
    dashboardReport,
  } = useDemo();

  const totalInstitutions =
    liveInstitutions.length > 0 ? liveInstitutions.length : organizations.length;
  const pendingInstitutions =
    dashboardReport?.pendingInstitutions ??
    liveInstitutions.filter((inst) => inst.status === "PENDING_VERIFICATION").length;
  const activeGuarantees = guarantees.filter((g) => g.status === "ACTIVE");
  const totalGuarantees = dashboardReport?.totalGuarantees ?? guarantees.length;
  const activeExposure =
    dashboardReport?.totalActiveExposure ??
    activeGuarantees.reduce((sum, g) => sum + g.amount, 0);
  const degradedIntegrations = integrations.filter((item) => item.status !== "Healthy").length;
  const healthyAdapters = integrations.filter((item) => item.status === "Healthy").length;
  const healthRate = integrations.length
    ? Math.round((healthyAdapters / integrations.length) * 100)
    : 100;

  const trendData =
    dashboardReport?.monthlyTrend && dashboardReport.monthlyTrend.length > 0
      ? dashboardReport.monthlyTrend.map((pt) => ({
          label: pt.label,
          current: pt.count,
          previous: Math.max(0, pt.count - 1),
        }))
      : [{ label: "Current", current: totalGuarantees, previous: 0 }];

  const monthlyBars =
    dashboardReport?.monthlyTrend && dashboardReport.monthlyTrend.length > 0
      ? dashboardReport.monthlyTrend.map((pt) => ({
          label: pt.label,
          value: pt.count,
          highlight: true,
        }))
      : [{ label: "MTD", value: totalGuarantees, highlight: true }];

  const inReviewApps = applications.filter((a) =>
    ["SUBMITTED", "ROUTED_TO_ISSUER", "PENDING_MAKER", "MAKER_IN_REVIEW", "PENDING_CHECKER", "CHECKER_IN_REVIEW", "PENDING_APPROVER", "APPROVER_IN_REVIEW"].includes(
      a.status,
    ),
  ).length;
  const expiringOrPending = guarantees.filter((g) => g.status === "EXPIRING_SOON").length;

  return (
    <div className="space-y-5">
      <DashboardToolbar
        title="Dashboard"
        secondaryAction={
          <span className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#ABEFC6] bg-[#ECFDF3] px-3 text-[12px] font-medium text-[#027A48]">
            <Check className="size-3.5" />
            Core services operational
          </span>
        }
        primaryAction={
          <Link href="/admin/audit" className={buttonStyles("primary")}>
            <ScrollText className="size-4" />
            Audit logs
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Registered institutions"
          value={String(totalInstitutions)}
          helper={
            pendingInstitutions > 0
              ? `${pendingInstitutions} awaiting verification`
              : "All onboarded active"
          }
          icon={Building2}
          tone="navy"
        />
        <StatCard
          label="Participating banks"
          value={String(dashboardReport?.activeIssuers ?? banks.length)}
          helper={`${healthyAdapters} healthy adapters`}
          icon={Landmark}
          tone="teal"
        />
        <StatCard
          label="Active guarantees"
          value={String(activeGuarantees.length)}
          helper={`${formatMoney(activeExposure, "ETB", true)} active value`}
          icon={ShieldCheck}
          tone="teal"
        />
        <StatCard
          label="Integration alerts"
          value={String(degradedIntegrations)}
          trend={degradedIntegrations > 0 ? "down" : "up"}
          change={degradedIntegrations > 0 ? `${degradedIntegrations} alert` : "Healthy"}
          helper={`${auditLogs.length} audit events recorded`}
          icon={AlertTriangle}
          tone="rose"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(320px,0.85fr)]">
        <AnalyticsHeroCard
          title="Registry issuance volume"
          heroValue={String(totalGuarantees)}
          delta={formatMoney(dashboardReport?.issuedFaceValue ?? activeExposure, "ETB", true)}
          deltaPositive
          deltaLabel="face value"
          trendData={trendData}
          currentLabel="Registered"
          previousLabel="Prior"
          valueFormatter={(val) => `${val} issued`}
          breakdownTitle="Registry status breakdown"
          moreHref="/admin/guarantees"
          segments={[
            { label: "Active", value: String(activeGuarantees.length), color: "#093566" },
            { label: "In review", value: String(inReviewApps), color: "#22C55E" },
            { label: "Expiring soon", value: String(expiringOrPending), color: "#F59E0B" },
          ]}
        />

        <div className="grid gap-5">
          <ActivityBarCard
            title="Monthly issuance"
            data={monthlyBars}
            moreHref="/admin/reports"
          />
          <TargetGaugeCard
            title="Adapter health rate"
            percentage={healthRate}
            subtitle={`${healthyAdapters} of ${integrations.length || banks.length} adapters healthy`}
            actionLabel="Show details"
            actionHref="/admin/integrations"
          />
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card className="overflow-hidden">
          <CardHeader
            title="Integration health"
            action={
              <Link
                href="/admin/integrations"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#093566] hover:underline"
              >
                Open monitor <ArrowRight className="size-3.5" />
              </Link>
            }
          />
          <div className="divide-y divide-[#F2F4F7]">
            {integrations.length === 0 ? (
              <p className="px-5 py-6 text-xs text-slate-500">No integration adapters configured yet.</p>
            ) : (
              integrations.slice(0, 6).map((item) => (
                <div key={item.id} className="flex items-center gap-3 px-5 py-3.5">
                  <div className="flex size-8 items-center justify-center rounded-lg bg-[#F2F4F7] text-[#475467]">
                    <Network className="size-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium text-[#101828]">{item.name}</p>
                    <p className="mt-0.5 text-[11.5px] text-[#667085]">
                      {item.category} · {item.latency}
                    </p>
                  </div>
                  <StatusBadge status={item.status} />
                </div>
              ))
            )}
          </div>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader
            title="Recent security & audit activity"
            action={
              <Link
                href="/admin/audit"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#093566] hover:underline"
              >
                View audit <ArrowRight className="size-3.5" />
              </Link>
            }
          />
          <div className="divide-y divide-[#F2F4F7]">
            {auditLogs.slice(0, 5).map((item) => (
              <div key={item.id} className="flex items-center gap-3 px-5 py-3.5">
                <div
                  className={
                    "flex size-8 items-center justify-center rounded-lg " +
                    (item.result === "Denied"
                      ? "bg-[#FEF3F2] text-[#B42318]"
                      : item.result === "Warning"
                        ? "bg-[#FFFAEB] text-[#B54708]"
                        : "bg-[#ECFDF3] text-[#027A48]")
                  }
                >
                  {item.result === "Denied" ? (
                    <LockKeyhole className="size-4" />
                  ) : item.result === "Warning" ? (
                    <ServerCog className="size-4" />
                  ) : (
                    <Activity className="size-4" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium text-[#101828]">{item.action}</p>
                  <p className="mt-0.5 text-[11.5px] text-[#667085]">
                    {item.actor} · {item.timestamp}
                  </p>
                </div>
                <StatusBadge status={item.result} />
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
