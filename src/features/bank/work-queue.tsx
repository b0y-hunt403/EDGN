"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, ListChecks } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { SearchAndFilterBar } from "@/components/shared/search-filter-bar";
import { DataTable, type DataColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/states";
import { PriorityBadge, StatusBadge } from "@/components/ui/status-badge";
import { useDemo } from "@/store/demo-store";
import { formatMoney } from "@/lib/utils";
import type { Application } from "@/types";

export function WorkQueue({
  queueType,
}: {
  queueType: "maker" | "checker" | "approver" | "signatory";
}) {
  const { applications, addToast } = useDemo();
  const [query, setQuery] = useState("");
  const [priority, setPriority] = useState("all");
  const [sort, setSort] = useState("sla");
  const router = useRouter();

  const statuses = useMemo(
    () =>
      queueType === "maker"
        ? [
            "SUBMITTED",
            "ROUTED_TO_ISSUER",
            "ISSUER_ACKNOWLEDGED",
            "PENDING_MAKER",
            "MAKER_IN_REVIEW",
            "UNDER_REVIEW",
            "RETURNED_TO_MAKER",
            "RETURNED_TO_APPLICANT",
            "MORE_INFORMATION_REQUIRED",
          ]
        : queueType === "checker"
          ? ["PENDING_CHECKER", "CHECKER_IN_REVIEW"]
          : queueType === "approver"
            ? ["PENDING_APPROVER", "APPROVER_IN_REVIEW"]
            : [
                "ISSUER_APPROVED",
                "PENDING_ISSUANCE_CONFIRMATION",
                "REGISTRY_EXCEPTION",
                "APPROVED",
                "PENDING_SIGNATURE",
              ],
    [queueType],
  );

  const rows = useMemo(() => {
    const needle = query.toLowerCase();
    const filtered = applications.filter(
      (item) =>
        statuses.includes(item.status) &&
        [item.reference, item.applicant, item.beneficiary, item.contractReference]
          .join(" ")
          .toLowerCase()
          .includes(needle) &&
        (priority === "all" || item.priority === priority),
    );
    return [...filtered].sort((a, b) =>
      sort === "amount"
        ? b.amount - a.amount
        : sort === "priority"
          ? ["Urgent", "High", "Normal"].indexOf(a.priority) -
            ["Urgent", "High", "Normal"].indexOf(b.priority)
          : a.sla.localeCompare(b.sla),
    );
  }, [applications, priority, query, sort, statuses]);

  const columns: DataColumn<Application>[] = [
    {
      key: "reference",
      header: "Application",
      render: (item) => (
        <div>
          <div className="flex items-center gap-2">
            <p className="font-mono text-xs font-bold text-[#07182C]">{item.reference}</p>
            <PriorityBadge priority={item.priority} />
          </div>
          <p className="mt-0.5 text-[11px] text-slate-400">{item.type}</p>
        </div>
      ),
    },
    {
      key: "parties",
      header: "Applicant / beneficiary",
      render: (item) => (
        <div>
          <p className="font-semibold text-slate-800">{item.applicant}</p>
          <p className="mt-0.5 max-w-64 truncate text-[11px] text-slate-400">
            {item.beneficiary}
          </p>
        </div>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      render: (item) => (
        <span className="font-mono text-xs font-semibold">{formatMoney(item.amount)}</span>
      ),
    },
    {
      key: "risk",
      header: "Risk",
      render: (item) => <StatusBadge status={item.riskLevel} label={item.riskLevel} />,
    },
    {
      key: "status",
      header: "Status",
      render: (item) => <StatusBadge status={item.status} />,
    },
    {
      key: "assignee",
      header: "Assignment",
      render: (item) => (
        <div>
          <p className="text-xs font-medium text-slate-700">{item.assignee}</p>
          <p className="mt-0.5 text-[11px] text-slate-400">{item.sla}</p>
        </div>
      ),
    },
  ];

  const cfg = {
    maker: {
      title: "Maker work queue",
      action: "maker",
    },
    checker: {
      title: "Checker independent review queue",
      action: "checker",
    },
    approver: {
      title: "Approver decision queue",
      action: "approver",
    },
    signatory: {
      title: "Issuance confirmation & registry queue",
      action: "sign",
    },
  }[queueType];

  const exportCsv = () => {
    const header = "Reference,Applicant,Beneficiary,Type,Amount,Status";
    const lines = rows.map((r) =>
      [r.reference, r.applicant, r.beneficiary, r.type, r.amount, r.status]
        .map((v) => `"${String(v).replaceAll('"', '""')}"`)
        .join(","),
    );
    const blob = new Blob([[header, ...lines].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ngelp-${queueType}-queue.csv`;
    a.click();
    URL.revokeObjectURL(url);
    addToast("Queue exported", `${rows.length} record(s) exported to CSV.`, "info");
  };

  return (
    <>
      <PageHeader
        title={cfg.title}
        actions={
          <Button variant="outline" onClick={exportCsv}>
            <Download className="size-4" />
            Export queue
          </Button>
        }
      />
      <Card className="overflow-hidden">
        <SearchAndFilterBar
          query={query}
          onQueryChange={setQuery}
          filters={[
            {
              ariaLabel: "Priority",
              value: priority,
              onChange: setPriority,
              options: [
                { label: "All priorities", value: "all" },
                { label: "Urgent", value: "Urgent" },
                { label: "High", value: "High" },
                { label: "Normal", value: "Normal" },
              ],
            },
            {
              ariaLabel: "Sort queue",
              value: sort,
              onChange: setSort,
              options: [
                { label: "Sort by SLA", value: "sla" },
                { label: "Sort by priority", value: "priority" },
                { label: "Sort by amount", value: "amount" },
              ],
            },
          ]}
        />
        <DataTable
          rows={rows}
          columns={columns}
          getRowKey={(item) => item.id}
          onRowClick={(item) => router.push(`/bank/applications/${item.id}/${cfg.action}`)}
          empty={
            <EmptyState
              title="No applications in this queue"
              description="Applications routed to this workflow stage appear here automatically."
              action={
                <Button
                  variant="outline"
                  onClick={() => {
                    setQuery("");
                    setPriority("all");
                  }}
                >
                  <ListChecks className="size-4" />
                  Clear filters
                </Button>
              }
            />
          }
        />
        <div className="border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500">
          {rows.length} application(s) in {queueType} queue · backed by PostgreSQL
        </div>
      </Card>
    </>
  );
}
