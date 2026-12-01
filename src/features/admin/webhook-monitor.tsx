"use client";

import { RefreshCw, Webhook } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState } from "@/components/shared/states";
import { useDemo } from "@/store/demo-store";

export function WebhookMonitor() {
  const { integrationEvents, refreshWorkspaceData, addToast } = useDemo();
  return (
    <>
      <PageHeader
        title="Integration & webhook events"
        actions={
          <Button
            variant="outline"
            onClick={() =>
              void refreshWorkspaceData().then(() =>
                addToast("Events refreshed", "Integration event ledger updated."),
              )
            }
          >
            <RefreshCw className="size-4" />
            Refresh
          </Button>
        }
      />
      <div className="grid gap-4">
        {integrationEvents.length === 0 ? (
          <Card>
            <EmptyState
              title="No integration events yet"
              description="Outbound webhook and adapter delivery events will appear here."
            />
          </Card>
        ) : (
          integrationEvents.map((delivery) => (
            <Card key={delivery.id}>
              <CardContent className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center">
                <div className="flex size-11 items-center justify-center rounded-lg bg-[#EEF4FA] text-[#093566]">
                  <Webhook className="size-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-mono text-xs font-bold text-[#07182C]">{delivery.id.slice(0, 12)}</p>
                    <StatusBadge status={delivery.status} />
                  </div>
                  <p className="mt-1.5 text-sm font-semibold text-slate-900">{delivery.eventType}</p>
                  <p className="mt-1 truncate text-xs text-slate-500">
                    {delivery.providerName || delivery.adapterType}
                    {delivery.errorMessage ? ` · ${delivery.errorMessage}` : ""}
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-6 text-xs">
                  <div><p className="text-slate-400">HTTP</p><p className="mt-1 font-semibold">{delivery.httpStatus ?? "—"}</p></div>
                  <div><p className="text-slate-400">Attempts</p><p className="mt-1 font-semibold">{delivery.attempts}</p></div>
                  <div><p className="text-slate-400">Time</p><p className="mt-1 font-semibold">{delivery.createdAt}</p></div>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </>
  );
}
