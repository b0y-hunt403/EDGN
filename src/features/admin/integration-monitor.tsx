"use client";

import { useState } from "react";
import {
  Activity,
  CheckCircle2,
  MoreHorizontal,
  PlugZap,
  RefreshCw,
  ServerCog,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { DetailDrawer } from "@/components/shared/detail-drawer";
import { EmptyState } from "@/components/shared/states";
import { useDemo } from "@/store/demo-store";
import type { IntegrationRecord } from "@/types";

export function IntegrationMonitor() {
  const { integrations, runIntegrationHealthCheck, refreshWorkspaceData, busyAction, addToast } = useDemo();
  const [selected, setSelected] = useState<IntegrationRecord | null>(null);

  const healthyCount = integrations.filter((i) => i.status === "Healthy").length;
  const degradedCount = integrations.filter((i) => i.status === "Degraded").length;
  const maintenanceCount = integrations.filter((i) => i.status === "Maintenance").length;

  return (
    <>
      <PageHeader
        title="Integration health"
        actions={
          <Button
            variant="outline"
            loading={busyAction !== null}
            onClick={() =>
              void refreshWorkspaceData().then(() =>
                addToast("Health checks refreshed", "Synchronized integration adapter statuses."),
              )
            }
          >
            <RefreshCw className="size-4" />
            Refresh checks
          </Button>
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        {[
          ["Healthy integrations", String(healthyCount), CheckCircle2, "text-emerald-700 bg-emerald-50"],
          ["Degraded", String(degradedCount), Activity, "text-amber-700 bg-amber-50"],
          ["Maintenance / Sandbox", String(maintenanceCount), ServerCog, "text-[#093566] bg-[#EEF4FA]"],
        ].map(([label, value, Icon, style]) => {
          const IconComponent = Icon as typeof Activity;
          return (
            <Card key={String(label)} className="flex items-center gap-4 p-4">
              <div className={"flex size-10 items-center justify-center rounded-lg " + style}>
                <IconComponent className="size-5" />
              </div>
              <div>
                <p className="text-xl font-semibold text-slate-950">{String(value)}</p>
                <p className="text-xs text-slate-500">{String(label)}</p>
              </div>
            </Card>
          );
        })}
      </div>
      <Card className="overflow-hidden">
        <CardHeader title="Configured adapters" />
        <div className="divide-y divide-slate-100">
          {integrations.length === 0 ? (
            <EmptyState title="No adapters configured" description="Configure an institutional core banking or verification adapter." />
          ) : (
            integrations.map((item) => (
              <button
                type="button"
                key={item.id}
                onClick={() => setSelected(item)}
                className="flex w-full flex-col gap-3 px-5 py-4 text-left transition hover:bg-slate-50 sm:flex-row sm:items-center"
              >
                <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                  <PlugZap className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900">{item.name}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{item.category}</p>
                </div>
                <div className="grid grid-cols-3 gap-6 text-xs sm:text-right">
                  <div>
                    <p className="text-slate-400">Mode</p>
                    <p className="mt-1 font-semibold text-slate-700">{item.availability}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">Status</p>
                    <p className="mt-1 font-semibold text-slate-700">{item.latency}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">Last check</p>
                    <p className="mt-1 font-semibold text-slate-700">{item.lastEvent}</p>
                  </div>
                </div>
                <StatusBadge status={item.status} />
                <MoreHorizontal className="size-4 text-slate-400" />
              </button>
            ))
          )}
        </div>
      </Card>
      <DetailDrawer
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected?.name ?? ""}
        description={selected?.category}
        footer={
          selected ? (
            <Button
              loading={busyAction === "health-" + selected.id}
              onClick={() => void runIntegrationHealthCheck(selected.id)}
            >
              Run live health check
            </Button>
          ) : null
        }
      >
        {selected ? (
          <div className="space-y-4">
            {[
              ["Status", selected.status],
              ["Mode", selected.availability],
              ["Details", selected.latency],
              ["Last health check", selected.lastEvent],
            ].map(([label, val]) => (
              <Card key={label} className="p-4">
                <CardContent className="p-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">{val}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : null}
      </DetailDrawer>
    </>
  );
}
