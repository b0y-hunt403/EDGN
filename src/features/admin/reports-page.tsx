"use client";

import { Download, FileBarChart, ShieldCheck } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { DonutChart, BarChart, VerticalBars } from "@/components/shared/charts";
import { useDemo } from "@/store/demo-store";
import { config } from "@/config/runtime";
import { currentAccessToken } from "@/services/auth.service";

export function AdminReportsPage() {
  const { guarantees, dashboardReport, addToast } = useDemo();

  const statusCounts = guarantees.reduce<Record<string, number>>((acc, g) => {
    acc[g.status] = (acc[g.status] ?? 0) + 1;
    return acc;
  }, {});

  const statusDistribution = [
    { label: "Active", value: statusCounts.ACTIVE ?? 0, color: "#093566" },
    { label: "Expiring Soon", value: statusCounts.EXPIRING_SOON ?? 0, color: "#F59E0B" },
    { label: "Claimed", value: statusCounts.CLAIMED ?? 0, color: "#DC2626" },
    { label: "Released / Expired", value: (statusCounts.RELEASED ?? 0) + (statusCounts.DISCHARGED ?? 0) + (statusCounts.EXPIRED ?? 0), color: "#64748B" },
  ].filter((d) => d.value > 0);

  const bankExposureMap = guarantees.reduce<Record<string, number>>((acc, g) => {
    acc[g.bank || "Unknown"] = (acc[g.bank || "Unknown"] ?? 0) + g.amount;
    return acc;
  }, {});
  const bankExposure = Object.entries(bankExposureMap).map(([label, total]) => ({
    label,
    value: Math.round(total / 1_000_000 * 100) / 100,
    formatted: `ETB ${(total / 1_000_000).toFixed(2)}M`,
  }));

  const monthlyBars =
    dashboardReport?.monthlyTrend && dashboardReport.monthlyTrend.length > 0
      ? dashboardReport.monthlyTrend.map((pt) => ({
          label: pt.label,
          value: pt.count,
        }))
      : [{ label: "Current", value: guarantees.length }];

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
    a.download = `ngelp-guarantees-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    addToast("CSV exported", "Live registry report downloaded.");
  };

  return (
    <>
      <PageHeader
        title="Reports & analytics"
        actions={
          <Button onClick={() => void exportCsv()}>
            <Download className="size-4" />
            Export Registry CSV
          </Button>
        }
      />
      <div className="grid gap-4 md:grid-cols-3">
        {[
          ["Network operations", `${dashboardReport?.totalGuarantees ?? guarantees.length} registered guarantees`, FileBarChart],
          ["Institutional activity", `${dashboardReport?.activeInstitutions ?? 0} active institutions`, ShieldCheck],
          ["Verification telemetry", `${dashboardReport?.verifiedChecksCount ?? 0} public/QR checks`, FileBarChart],
        ].map(([title, description, Icon]) => {
          const IconComponent = Icon as typeof FileBarChart;
          return (
            <Card key={String(title)} className="p-5">
              <IconComponent className="size-5 text-[#093566]" />
              <p className="mt-4 text-sm font-semibold text-slate-900">{String(title)}</p>
              <p className="mt-1 text-xs text-slate-500">{String(description)}</p>
            </Card>
          );
        })}
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Guarantee status distribution" />
          <CardContent>
            <DonutChart
              data={statusDistribution.length ? statusDistribution : [{ label: "No guarantees", value: 1, color: "#E2E8F0" }]}
              centerLabel="Guarantees"
              centerValue={String(dashboardReport?.totalGuarantees ?? guarantees.length)}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader title="Exposure by bank (ETB M)" />
          <CardContent>
            <BarChart data={bankExposure.length ? bankExposure : [{ label: "No active exposure", value: 0, formatted: "ETB 0" }]} />
          </CardContent>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader title="Monthly issuance" />
          <CardContent><VerticalBars data={monthlyBars} /></CardContent>
        </Card>
      </div>
    </>
  );
}
