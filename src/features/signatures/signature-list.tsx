"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, FileSignature, ShieldCheck, Stamp } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { DataTable, type DataColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/states";
import { StatusBadge } from "@/components/ui/status-badge";
import { ApiClient } from "@/lib/api-client";
import { config } from "@/config/runtime";
import { currentAccessToken } from "@/services/auth.service";
import { useDemo } from "@/store/demo-store";
import { formatMoney } from "@/lib/utils";
import type { Application } from "@/types";

interface ConfirmationRow {
  id: string;
  reference: string;
  application_reference: string;
  guarantee_reference: string | null;
  issuer_instrument_ref: string;
  source_channel: string;
  validation_status: string;
  amount: string;
  received_at: string;
}

export function SignatureList() {
  const { applications } = useDemo();
  const router = useRouter();
  const [confirmations, setConfirmations] = useState<ConfirmationRow[]>([]);

  useEffect(() => {
    const client = new ApiClient({
      baseUrl: config.apiBaseUrl,
      getToken: currentAccessToken,
    });
    client
      .get<{ content: ConfirmationRow[] }>("/api/v1/issuance/confirmations")
      .then((res) => setConfirmations(res.content ?? []))
      .catch(() => setConfirmations([]));
  }, [applications]);

  const pendingConfirmation = applications.filter((a) =>
    [
      "PENDING_ISSUANCE_CONFIRMATION",
      "ISSUER_APPROVED",
      "REGISTRY_EXCEPTION",
      "APPROVED",
      "PENDING_SIGNATURE",
    ].includes(a.status),
  );

  const appColumns: DataColumn<Application>[] = [
    {
      key: "reference",
      header: "Application",
      render: (item) => (
        <div>
          <p className="font-mono text-xs font-bold text-[#093566]">{item.reference}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">{item.type}</p>
        </div>
      ),
    },
    {
      key: "parties",
      header: "Applicant / Beneficiary",
      render: (item) => (
        <div>
          <p className="text-xs font-semibold text-slate-800">{item.applicant}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">{item.beneficiary}</p>
        </div>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      render: (item) => <span className="font-mono text-xs font-semibold">{formatMoney(item.amount)}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (item) => <StatusBadge status={item.status} />,
    },
    {
      key: "action",
      header: "",
      render: (item) => (
        <Button
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            router.push(`/bank/applications/${item.id}/sign`);
          }}
        >
          Confirm issuance
        </Button>
      ),
    },
  ];

  const confColumns: DataColumn<ConfirmationRow>[] = [
    {
      key: "reference",
      header: "Confirmation Ref",
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">{row.reference}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">App: {row.application_reference}</p>
        </div>
      ),
    },
    {
      key: "instrument",
      header: "Issuer Instrument Ref",
      render: (row) => <span className="font-mono text-xs">{row.issuer_instrument_ref}</span>,
    },
    {
      key: "guarantee",
      header: "Registry Guarantee",
      render: (row) => (
        <span className="font-mono text-xs font-semibold text-[#093566]">
          {row.guarantee_reference ?? "Quarantined"}
        </span>
      ),
    },
    {
      key: "status",
      header: "Validation",
      render: (row) => <StatusBadge status={row.validation_status} />,
    },
    {
      key: "channel",
      header: "Channel",
      render: (row) => <span className="text-xs text-slate-600">{row.source_channel}</span>,
    },
  ];

  const validatedCount = confirmations.filter((c) => c.validation_status === "VALIDATED").length;
  const quarantinedCount = confirmations.filter((c) => c.validation_status === "QUARANTINED").length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Issuance confirmation & signature console"
        description="Approved applications awaiting authoritative issuer confirmation and National Registry publication."
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Awaiting confirmation"
          value={String(pendingConfirmation.length)}
          icon={FileSignature}
          tone="amber"
        />
        <StatCard
          label="Validated confirmations"
          value={String(validatedCount)}
          icon={BadgeCheck}
          tone="teal"
        />
        <StatCard
          label="Quarantined exceptions"
          value={String(quarantinedCount)}
          icon={Stamp}
          tone="rose"
        />
        <StatCard
          label="Total confirmations"
          value={String(confirmations.length)}
          icon={ShieldCheck}
          tone="navy"
        />
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Approved applications awaiting issuer confirmation
          </h2>
        </div>
        <DataTable
          rows={pendingConfirmation}
          columns={appColumns}
          getRowKey={(item) => item.id}
          onRowClick={(item) => router.push(`/bank/applications/${item.id}/sign`)}
          empty={
            <EmptyState
              title="No applications awaiting confirmation"
              description="Applications approved by an Issuer Approver will appear here for authoritative issuance confirmation."
            />
          }
        />
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Issuance confirmation ledger
          </h2>
        </div>
        <DataTable
          rows={confirmations}
          columns={confColumns}
          getRowKey={(row) => row.id}
          empty={
            <EmptyState
              title="No issuance confirmations yet"
              description="Recorded issuer confirmations and quarantined exceptions appear here."
            />
          }
        />
      </Card>
    </div>
  );
}
