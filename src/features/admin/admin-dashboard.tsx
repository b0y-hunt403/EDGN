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
import { issuanceTrendSeries, monthlyIssuance } from "@/mocks/dashboard";
import { useDemo } from "@/store/demo-store";

export function AdminDashboard() {
  const { organizations, liveInstitutions, banks, guarantees, integrations, auditLogs } = useDemo();
  const totalInstitutions =
    liveInstitutions.length > 0 ? liveInstitutions.length : organizations.length;
  const pendingInstitutions = liveInstitutions.filter(
    (inst) => inst.status === "PENDING_VERIFICATION",
  ).length;
  const activeGuarantees = guarantees.filter((g) => g.status === "ACTIVE");
  const activeExposure = activeGuarantees.reduce((sum, g) => sum + g.amount, 0);
  const degradedIntegrations = integrations.filter(
    (item) => item.status !== "Healthy",
  ).length;
  const healthyAdapters = banks.filter((b) => b.integrationStatus === "Healthy").length;
  const healthRate = banks.length ? Math.round((healthyAdapters / banks.length) * 100) : 96;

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
          change="4.8%"
          trend="up"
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
          value={String(banks.length)}
          helper={`${healthyAdapters} healthy adapters`}
          icon={Landmark}
          tone="teal"
        />
        <StatCard
          label="Active guarantees"
          value={String(activeGuarantees.length)}
          change="15.5%"
          trend="up"
          helper={`${activeExposure > 0 ? "ETB " + (activeExposure / 1_000_000).toFixed(2) + "M" : "ETB 0"} active value`}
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
          heroValue="4,862"
          delta="24.4%"
          deltaPositive
          deltaLabel="vs. last period"
          trendData={issuanceTrendSeries}
          currentLabel="This month"
          previousLabel="Last month"
          valueFormatter={(val) => `${val} issued`}
          breakdownTitle="Registry status breakdown"
          moreHref="/admin/guarantees"
          segments={[
            { label: "Active (68%)", value: "3,306", color: "#093566" },
            { label: "In review (14%)", value: "681", color: "#22C55E" },
            { label: "Pending & expiring (18%)", value: "875", color: "#F59E0B" },
          ]}
        />

        <div className="grid gap-5">
          <ActivityBarCard
            title="Monthly issuance"
            data={monthlyIssuance}
            moreHref="/admin/reports"
          />
          <TargetGaugeCard
            title="Adapter health rate"
            percentage={healthRate}
            subtitle={`${healthyAdapters} of ${banks.length} bank adapters healthy`}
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
            {integrations.slice(0, 6).map((item) => (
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
            ))}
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
