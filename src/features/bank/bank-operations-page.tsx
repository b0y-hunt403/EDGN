"use client";

import Link from "next/link";
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  CircleDollarSign,
  Download,
  FileClock,
  Gavel,
  RefreshCw,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button, buttonStyles } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { BarChart, DonutChart, VerticalBars } from "@/components/shared/charts";
import { EmptyState } from "@/components/shared/states";
import { useDemo } from "@/store/demo-store";
import { formatMoney } from "@/lib/utils";
import { config } from "@/config/runtime";
import { currentAccessToken } from "@/services/auth.service";

export type BankOperationsView =
  | "collateral"
  | "alerts"
  | "instructions"
  | "exposure"
  | "reports"
  | "history";

export function BankOperationsPage({ view }: { view: BankOperationsView }) {
  const {
    applications,
    integrations,
    guarantees,
    disputes,
    dashboardReport,
    refreshWorkspaceData,
    addToast,
  } = useDemo();

  const exportCsv = async () => {
    const token = currentAccessToken();
    const res = await fetch(`${config.apiBaseUrl}/api/v1/reports/guarantees/export.csv`, {
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (!res.ok) {
      addToast("Export failed", "Could not download CSV report.", "danger");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `issuer-portfolio-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    addToast("Report exported", "Scoped issuer portfolio CSV downloaded.");
  };

  if (view === "reports" || view === "exposure") {
    const activeExposure =
      dashboardReport?.totalActiveExposure ??
      guarantees.filter((g) => g.status === "ACTIVE").reduce((s, g) => s + g.amount, 0);
    const typeCounts = guarantees.reduce<Record<string, number>>((acc, g) => {
      acc[g.type] = (acc[g.type] ?? 0) + g.amount;
      return acc;
    }, {});
    const typeColors = ["#093566", "#22C55E", "#F59E0B", "#0EA5E9", "#64748B"];
    const typeData = Object.entries(typeCounts).map(([label, amount], idx) => ({
      label,
      value: Math.round((amount / 1_000_000) * 100) / 100,
      color: typeColors[idx % typeColors.length],
    }));

    const applicantExposure = Object.entries(
      guarantees.reduce<Record<string, number>>((acc, g) => {
        acc[g.applicant || "Applicant"] = (acc[g.applicant || "Applicant"] ?? 0) + g.amount;
        return acc;
      }, {}),
    ).map(([label, total]) => ({
      label,
      value: Math.round((total / 1_000_000) * 100) / 100,
      formatted: formatMoney(total, "ETB", true),
    }));

    const monthlyBars =
      dashboardReport?.monthlyTrend?.map((m) => ({ label: m.label, value: m.count })) ?? [
        { label: "Current", value: guarantees.length },
      ];

    const flaggedApps = applications.filter((a) =>
      ["REGISTRY_EXCEPTION", "RETURNED_TO_MAKER", "ISSUER_REJECTED"].includes(a.status),
    ).length;

    return (
      <>
        <PageHeader
          title={view === "exposure" ? "Contract exposure" : "Guarantee reporting"}
          actions={
            <Button variant="outline" onClick={() => void exportCsv()}>
              <Download className="size-4" />
              Export CSV
            </Button>
          }
        />
        <div className="grid gap-4 sm:grid-cols-3">
          {[
            ["Outstanding exposure", formatMoney(activeExposure, "ETB", true), "Active registered portfolio"],
            ["Guarantees issued", String(dashboardReport?.totalGuarantees ?? guarantees.length), "Across all statuses"],
            ["Exceptions / returned", String(flaggedApps), "Requires workflow follow-up"],
          ].map(([label, value, helper]) => (
            <Card key={label} className="p-5">
              <p className="text-xs font-medium text-slate-500">{label}</p>
              <p className="mt-2 text-2xl font-semibold text-slate-950">{value}</p>
              <p className="mt-2 text-xs text-slate-500">{helper}</p>
            </Card>
          ))}
        </div>
        <div className="mt-6 grid gap-6 xl:grid-cols-2">
          <Card>
            <CardHeader title="Exposure by guarantee type (ETB M)" />
            <CardContent>
              <DonutChart
                data={typeData.length ? typeData : [{ label: "No exposure", value: 1, color: "#E2E8F0" }]}
                centerLabel="Exposure"
                centerValue={formatMoney(activeExposure, "ETB", true)}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader title="Exposure by applicant (ETB M)" />
            <CardContent>
              <BarChart
                data={
                  applicantExposure.length
                    ? applicantExposure
                    : [{ label: "No active instruments", value: 0, formatted: "ETB 0" }]
                }
              />
            </CardContent>
          </Card>
          <Card className="xl:col-span-2">
            <CardHeader title="Monthly guarantee issuance" />
            <CardContent>
              <VerticalBars data={monthlyBars} />
            </CardContent>
          </Card>
        </div>
      </>
    );
  }

  if (view === "collateral") {
    return (
      <>
        <PageHeader
          title="Collateral coordination"
          actions={
            <Button variant="outline" onClick={() => void refreshWorkspaceData()}>
              <RefreshCw className="size-4" />
              Refresh
            </Button>
          }
        />
        <div className="grid gap-4">
          {applications.length === 0 ? (
            <Card><EmptyState title="No applications" description="Applications requiring collateral review appear here." /></Card>
          ) : (
            applications.slice(0, 10).map((item) => (
              <Card key={item.id}>
                <CardContent className="flex flex-col gap-4 p-5 md:flex-row md:items-center">
                  <div className="flex size-11 items-center justify-center rounded-lg bg-[#EEF4FA] text-[#093566]">
                    <CircleDollarSign className="size-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-mono text-xs font-bold text-[#07182C]">{item.reference}</p>
                      <StatusBadge status={item.collateralStatus} />
                    </div>
                    <p className="mt-1.5 text-sm font-semibold text-slate-900">
                      {item.applicant} · {formatMoney(item.amount)}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Workflow stage: {item.status.replaceAll("_", " ")}
                    </p>
                  </div>
                  <Link
                    href={`/bank/applications/${item.id}/maker`}
                    className={buttonStyles("outline", "sm")}
                  >
                    Open review
                  </Link>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      </>
    );
  }

  if (view === "instructions") {
    const courtItems = disputes.filter((d) => d.status === "COURT_REFERRED" || d.status === "OPEN");
    return (
      <>
        <PageHeader title="Dispute & court instructions" />
        <div className="grid gap-4">
          {courtItems.length === 0 ? (
            <Card><EmptyState title="No active instructions" description="Judicial or dispute holds will appear here." /></Card>
          ) : (
            courtItems.map((d) => (
              <Card key={d.id}>
                <CardContent className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center">
                  <div className="flex size-11 items-center justify-center rounded-lg bg-violet-50 text-violet-700">
                    <Gavel className="size-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap gap-2">
                      <p className="font-mono text-xs font-bold text-[#07182C]">{d.caseNumber}</p>
                      <StatusBadge status={d.status} />
                    </div>
                    <p className="mt-1.5 text-sm font-semibold text-slate-900">{d.subject}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {d.guaranteeReference} · {d.applicant} vs {d.beneficiary}
                    </p>
                  </div>
                  <Link href="/bank/disputes" className={buttonStyles("outline", "sm")}>
                    Open disputes
                  </Link>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      </>
    );
  }

  if (view === "history") {
    return (
      <>
        <PageHeader title="Approval & issuance history" />
        <Card className="overflow-hidden">
          {guarantees.length === 0 ? (
            <EmptyState title="No registered guarantees yet" />
          ) : (
            guarantees.slice(0, 15).map((item) => (
              <Link
                key={item.id}
                href={`/bank/guarantees/${item.id}`}
                className="flex items-center gap-4 border-b border-slate-100 px-5 py-4 transition hover:bg-slate-50 last:border-0"
              >
                <div className="flex size-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                  <BadgeCheck className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-xs font-bold text-[#07182C]">{item.reference}</p>
                  <p className="mt-1 text-xs text-slate-500">{item.applicant} · {item.type}</p>
                </div>
                <p className="hidden text-xs text-slate-500 sm:block">{item.issueDate}</p>
                <StatusBadge status={item.status} />
              </Link>
            ))
          )}
        </Card>
      </>
    );
  }

  const pendingConfirmations = applications.filter((a) =>
    ["ISSUER_APPROVED", "PENDING_ISSUANCE_CONFIRMATION", "REGISTRY_EXCEPTION"].includes(a.status),
  );
  const degradedInt = integrations.find((item) => item.status !== "Healthy");
  const alerts = [
    ...pendingConfirmations.map((app) => ({
      title: `Issuance confirmation pending: ${app.reference}`,
      detail: `${app.applicant} · ${formatMoney(app.amount)} (${app.status.replaceAll("_", " ")})`,
      severity: app.status === "REGISTRY_EXCEPTION" ? "High" : "Medium",
      href: `/bank/applications/${app.id}/sign`,
      icon: FileClock,
    })),
    ...(degradedInt
      ? [
          {
            title: `Adapter notice: ${degradedInt.name}`,
            detail: `${degradedInt.category} · ${degradedInt.latency}`,
            severity: "Medium",
            href: "/bank/admin/monitoring",
            icon: AlertTriangle,
          },
        ]
      : []),
    ...(pendingConfirmations.length === 0 && !degradedInt
      ? [
          {
            title: "All issuer queues & adapters operational",
            detail: `${guarantees.length} guarantees synchronized with National Registry.`,
            severity: "Information",
            href: "/bank",
            icon: CheckCircle2,
          },
        ]
      : []),
  ];

  return (
    <>
      <PageHeader title="Operational alerts" />
      <div className="grid gap-4">
        {alerts.map((item) => (
          <Card key={item.title}>
            <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
              <div
                className={
                  "flex size-11 items-center justify-center rounded-lg " +
                  (item.severity === "High"
                    ? "bg-rose-50 text-rose-700"
                    : item.severity === "Medium"
                      ? "bg-amber-50 text-amber-700"
                      : "bg-emerald-50 text-emerald-700")
                }
              >
                <item.icon className="size-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                <p className="mt-1 text-xs text-slate-500">{item.detail}</p>
              </div>
              <StatusBadge status={item.severity} label={item.severity} />
              <Link href={item.href} className={buttonStyles("outline", "sm")}>
                Inspect
              </Link>
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
