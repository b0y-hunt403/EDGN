"use client";

import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Braces,
  CheckCircle2,
  Clock3,
  KeyRound,
  ServerCog,
  Webhook,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/ui/status-badge";
import { buttonStyles } from "@/components/ui/button";
import { CodeBlock } from "@/features/developer/code-block";
import {
  ActivityBarCard,
  AnalyticsHeroCard,
  DashboardToolbar,
  TargetGaugeCard,
} from "@/components/shared/dashboard-widgets";
import { apiTrafficTrendSeries, dailyApiUsage } from "@/mocks/dashboard";
import { apiClients, apiProducts, webhookDeliveries } from "@/mocks/developer";

const quickstart =
  "curl --request GET \\\n  --url https://sandbox.api.edgn.gov.et/api/v1/verify/EDGN-V-2026-004871 \\\n  --header 'Authorization: Bearer $NGELP_ACCESS_TOKEN' \\\n  --header 'Accept: application/json'";

export function DeveloperDashboard() {
  return (
    <div className="space-y-5">
      <DashboardToolbar
        title="Dashboard"
        secondaryAction={<StatusBadge status="HEALTHY" />}
        primaryAction={
          <Link href="/developer/explorer" className={buttonStyles("primary")}>
            <Braces className="size-4" />
            Endpoint explorer
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="API requests MTD"
          value="18,429"
          change="12.4%"
          trend="up"
          helper="Last 30 days"
          icon={Activity}
          tone="navy"
        />
        <StatCard
          label="Success rate"
          value="99.98%"
          change="0.02%"
          trend="up"
          helper="30-day availability"
          icon={CheckCircle2}
          tone="teal"
        />
        <StatCard
          label="Median latency"
          value="184 ms"
          helper="p95 · 412 ms"
          icon={Clock3}
          tone="amber"
        />
        <StatCard
          label="Active clients"
          value={String(apiClients.filter((item) => item.status === "Active").length)}
          helper="1 sandbox · 1 production"
          icon={KeyRound}
          tone="violet"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(320px,0.85fr)]">
        <AnalyticsHeroCard
          title="API traffic volume"
          heroValue="18,429"
          delta="12.4%"
          deltaPositive
          deltaLabel="vs. last week"
          trendData={apiTrafficTrendSeries}
          currentLabel="This week"
          previousLabel="Last week"
          valueFormatter={(val) => `${val.toLocaleString()} calls`}
          breakdownTitle="Traffic by product"
          moreHref="/developer/docs"
          segments={[
            { label: "Verification API", value: "11,240", color: "#093566" },
            { label: "Registry API", value: "5,180", color: "#22C55E" },
            { label: "Webhook events", value: "2,009", color: "#F59E0B" },
          ]}
        />

        <div className="grid gap-5">
          <ActivityBarCard
            title="Daily API requests"
            data={dailyApiUsage}
            moreHref="/developer/explorer"
          />
          <TargetGaugeCard
            title="Webhook delivery rate"
            percentage={99}
            subtitle="99.98% delivery SLA across 30 days"
            actionLabel="Show details"
            actionHref="/developer/webhooks"
          />
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(360px,0.8fr)]">
        <Card>
          <CardHeader
            title="Make your first verification request"
            action={
              <Link
                href="/developer/docs"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#093566] hover:underline"
              >
                Read documentation <ArrowRight className="size-3.5" />
              </Link>
            }
          />
          <CardContent>
            <CodeBlock code={quickstart} />
          </CardContent>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader
            title="Recent webhook deliveries"
            action={
              <Link
                href="/developer/webhooks"
                className="text-xs font-medium text-[#093566] hover:underline"
              >
                View all
              </Link>
            }
          />
          <div className="divide-y divide-[#F2F4F7]">
            {webhookDeliveries.slice(0, 4).map((item) => (
              <div key={item.id} className="flex items-center gap-3 px-5 py-3.5">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#EEF4FA] text-[#093566]">
                  <Webhook className="size-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-mono text-xs font-semibold text-[#101828]">
                    {item.event}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#667085]">
                    {item.timestamp} · HTTP {item.responseCode}
                  </p>
                </div>
                <StatusBadge status={item.status} />
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <CardHeader title="Available API products" />
        <div className="grid divide-y divide-[#F2F4F7] lg:grid-cols-3 lg:divide-x lg:divide-y-0">
          {apiProducts.map((product) => (
            <div key={product.name} className="p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <div className="flex size-9 items-center justify-center rounded-lg bg-[#F2F4F7] text-[#344054]">
                  <ServerCog className="size-4" />
                </div>
                <StatusBadge status={product.status} />
              </div>
              <h3 className="mt-4 text-sm font-semibold text-[#101828]">{product.name}</h3>
              <p className="mt-1.5 text-xs leading-5 text-[#667085]">{product.description}</p>
              <div className="mt-4 flex items-center justify-between text-[11px] text-[#667085]">
                <span>Version {product.version}</span>
                <span>{product.availability} availability</span>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
