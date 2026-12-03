"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Download,
  ShieldCheck,
  Stamp,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button, buttonStyles } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form-controls";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { DonutChart, BarChart } from "@/components/shared/charts";
import { DataTable, type DataColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/states";
import { StatusBadge } from "@/components/ui/status-badge";
import { ApiClient } from "@/lib/api-client";
import { config } from "@/config/runtime";
import { currentAccessToken } from "@/services/auth.service";
import { useDemo } from "@/store/demo-store";
import { formatMoney } from "@/lib/utils";
import type { Guarantee, GuaranteeStatus, SignatureStatus } from "@/types";

interface ProductMeta {
  title: string;
  referenceLabel: string;
  description: string;
}

const PRODUCT_META: Record<string, ProductMeta> = {
  BID_GUARANTEE: {
    title: "Bid Guarantee Monitoring",
    referenceLabel: "Bid / Tender Reference",
    description: "Tender security instruments, bid validity windows, and procurement authority obligations.",
  },
  PERFORMANCE_GUARANTEE: {
    title: "Performance Guarantee Monitoring",
    referenceLabel: "Performance Contract Ref",
    description: "Contract execution bonds, performance milestones, and release/claim exposure.",
  },
  ADVANCE_PAYMENT_GUARANTEE: {
    title: "Advance Payment Guarantee Monitoring",
    referenceLabel: "Advance / Contract Ref",
    description: "Mobilization advance protections, amortization validity, and underlying contract linkage.",
  },
  RETENTION_GUARANTEE: {
    title: "Retention Guarantee Monitoring",
    referenceLabel: "Retention / Completion Ref",
    description: "Defects-liability retention releases and post-completion guarantee obligations.",
  },
  PAYMENT_GUARANTEE: {
    title: "Payment Guarantee Monitoring",
    referenceLabel: "Payment / Supply Ref",
    description: "Commercial payment obligations, invoice settlement schedules, and beneficiary claims.",
  },
  SUPPLIERS_CREDIT_GUARANTEE: {
    title: "Suppliers' Credit Guarantee Monitoring",
    referenceLabel: "Credit Agreement Ref",
    description: "Trade credit facilities, deferred payment tenors, and supplier financing exposure.",
  },
  CUSTOMS_DUTY_GUARANTEE: {
    title: "Customs Duty Guarantee Monitoring",
    referenceLabel: "Customs Declaration Ref",
    description: "Temporary import, bonded warehouse, and customs duty deferment instruments.",
  },
  CUSTOMS_DISPUTE_GUARANTEE: {
    title: "Customs Dispute Guarantee Monitoring",
    referenceLabel: "Assessment / Appeal Ref",
    description: "Customs valuation dispute securities pending administrative or judicial determination.",
  },
  LOAN_CREDIT_GUARANTEE: {
    title: "Loan / Credit Guarantee Monitoring",
    referenceLabel: "Facility Agreement Ref",
    description: "Indirect credit risk sharing and institutional lending guarantee commitments.",
  },
  SHIPPING_STEAMER_GUARANTEE: {
    title: "Shipping / Steamer's Guarantee Monitoring",
    referenceLabel: "Bill of Lading / Cargo Ref",
    description: "Maritime cargo release indemnities prior to original bill-of-lading presentation.",
  },
  FOREIGN_BANK_GUARANTEE: {
    title: "Foreign Bank Guarantee Monitoring",
    referenceLabel: "Counter-Guarantee / SWIFT Ref",
    description: "Cross-border counter-guarantees, correspondent bank undertakings, and MT760 confirmations.",
  },
  OTHER_CONTRACT_GUARANTEE: {
    title: "Other Contract Guarantee Monitoring",
    referenceLabel: "Contract / Instrument Ref",
    description: "Program-specific and specialized contractual guarantee obligations.",
  },
};

function displayDate(date?: string | null): string {
  if (!date || !date.includes("-")) return date || "—";
  const [year, month, day] = date.slice(0, 10).split("-");
  const monthNames = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  return `${day} ${monthNames[Number(month) - 1] ?? month} ${year}`;
}

function mapRow(row: Record<string, unknown>): Guarantee {
  return {
    id: String(row.id),
    reference: String(row.reference),
    verificationReference: String(row.verificationReference ?? row.reference),
    bankGuaranteeNumber: String(row.issuerGuaranteeNumber ?? row.reference),
    issuerConfirmationRef: row.issuerConfirmationRef ? String(row.issuerConfirmationRef) : undefined,
    applicant: String(row.applicantName ?? ""),
    beneficiary: String(row.beneficiaryName ?? ""),
    bank: String(row.issuerName ?? ""),
    branch: String(row.branch ?? "Head Office"),
    type: String(row.guaranteeType ?? "Bid Guarantee"),
    productCode: row.productCode ? String(row.productCode) : null,
    productName: row.productName ? String(row.productName) : null,
    amount: Number(row.amount ?? 0),
    currency: "ETB",
    issueDate: row.issueDate ? displayDate(String(row.issueDate).slice(0, 10)) : "—",
    effectiveDate: row.effectiveDate ? String(row.effectiveDate).slice(0, 10) : undefined,
    expiryDate: row.expiryDate ? displayDate(String(row.expiryDate).slice(0, 10)) : "—",
    remainingDays: row.remainingDays != null ? Number(row.remainingDays) : null,
    contractReference: String(row.contractReference ?? "—"),
    contractTitle: String(row.contractTitle ?? row.guaranteeType ?? "Guarantee Instrument"),
    tenderReference: row.tenderReference ? String(row.tenderReference) : null,
    procurementReference: row.procurementReference ? String(row.procurementReference) : null,
    applicationPurpose: row.applicationPurpose ? String(row.applicationPurpose) : null,
    status: String(row.status ?? "ACTIVE") as GuaranteeStatus,
    registryStatus: row.registryStatus ? String(row.registryStatus) : "REGISTERED",
    lifecycleStatus: row.lifecycleStatus ? String(row.lifecycleStatus) : String(row.status ?? "ACTIVE"),
    deliveryStatus: row.deliveryStatus ? String(row.deliveryStatus) : "DELIVERED",
    dischargeStatus: row.dischargeStatus ? String(row.dischargeStatus) : "NOT_DISCHARGED",
    version: Number(row.version ?? 1),
    publicVisibleAmount: Boolean(row.publicVisibleAmount ?? true),
    signatureStatus: (row.signatureStatus as SignatureStatus) ?? "SIGNED",
    documents: [],
    versions: [],
    timeline: [],
  };
}

export function GuaranteeMonitoring({
  portal = "bank",
  productCode,
}: {
  portal?: "bank" | "admin";
  productCode?: string;
}) {
  const router = useRouter();
  const { guarantees: storeGuarantees, products, addToast } = useDemo();

  const normalizedProductCode = productCode?.trim().toUpperCase() || undefined;
  const activeProduct = products.find((p) => p.code === normalizedProductCode);
  const productMeta = normalizedProductCode ? PRODUCT_META[normalizedProductCode] : undefined;

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [sortBy, setSortBy] = useState("created_at");
  const [sortDir, setSortDir] = useState<"DESC" | "ASC">("DESC");
  const [page, setPage] = useState(0);
  const pageSize = 12;

  const [rows, setRows] = useState<Guarantee[]>([]);
  const [totalElements, setTotalElements] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setPage(0);
  }, [normalizedProductCode]);

  const loadGuarantees = useCallback(async () => {
    setLoading(true);
    try {
      const client = new ApiClient({
        baseUrl: config.apiBaseUrl,
        getToken: currentAccessToken,
      });
      const params = new URLSearchParams();
      if (normalizedProductCode) params.set("productCode", normalizedProductCode);
      if (status !== "ALL") params.set("status", status);
      if (fromDate) params.set("from", fromDate);
      if (toDate) params.set("to", toDate);
      if (query.trim()) params.set("search", query.trim());
      params.set("sortBy", sortBy);
      params.set("sortDir", sortDir);
      params.set("page", String(page));
      params.set("size", String(pageSize));

      const res = await client.get<{
        content: Array<Record<string, unknown>>;
        totalElements: number;
      }>(`/api/v1/guarantees?${params.toString()}`);

      setRows((res.content ?? []).map(mapRow));
      setTotalElements(Number(res.totalElements ?? 0));
    } catch {
      const fallback = storeGuarantees.filter(
        (g) => !normalizedProductCode || g.productCode === normalizedProductCode,
      );
      setRows(fallback);
      setTotalElements(fallback.length);
    } finally {
      setLoading(false);
    }
  }, [normalizedProductCode, status, fromDate, toDate, query, sortBy, sortDir, page, storeGuarantees]);

  useEffect(() => {
    void loadGuarantees();
  }, [loadGuarantees]);

  const scopedForStats = useMemo(
    () =>
      rows.length > 0 || normalizedProductCode
        ? rows
        : storeGuarantees,
    [rows, normalizedProductCode, storeGuarantees],
  );

  const byStatus = {
    ACTIVE: scopedForStats.filter((g) => g.status === "ACTIVE").length,
    PENDING: scopedForStats.filter((g) =>
      ["PENDING_APPROVAL", "PENDING_SIGNATURE", "UNDER_REVIEW"].includes(g.status),
    ).length,
    EXPIRING_SOON: scopedForStats.filter((g) => g.status === "EXPIRING_SOON").length,
  };
  const total = Math.max(scopedForStats.length, 1);
  const exposure = scopedForStats
    .filter((g) => g.status === "ACTIVE" || g.status === "EXPIRING_SOON")
    .reduce((sum, g) => sum + g.amount, 0);

  const donutData = [
    { label: "Active", value: Math.round((byStatus.ACTIVE / total) * 100), color: "#093566" },
    { label: "Pending", value: Math.round((byStatus.PENDING / total) * 100), color: "#D97706" },
    { label: "Expiring soon", value: Math.round((byStatus.EXPIRING_SOON / total) * 100), color: "#DC2626" },
  ].filter((item) => item.value > 0);

  const byType = useMemo(() => {
    const counts: Record<string, number> = {};
    scopedForStats.forEach((g) => {
      const key = g.productName || g.type;
      counts[key] = (counts[key] ?? 0) + 1;
    });
    return Object.entries(counts).map(([label, value]) => ({ label, value }));
  }, [scopedForStats]);

  const referenceHeader = productMeta?.referenceLabel ?? "Underlying / Contract Ref";

  const columns: DataColumn<Guarantee>[] = [
    {
      key: "reference",
      header: "Guarantee",
      render: (item) => (
        <div>
          <div className="flex items-center gap-2">
            <p className="font-mono text-xs font-bold text-[#07182C]">{item.reference}</p>
            <StatusBadge status={item.status} />
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {item.productName ?? item.type}
          </p>
        </div>
      ),
    },
    {
      key: "underlyingRef",
      header: referenceHeader,
      render: (item) => (
        <div>
          <p className="font-mono text-xs font-medium text-slate-800">
            {normalizedProductCode === "BID_GUARANTEE"
              ? item.tenderReference || item.procurementReference || item.contractReference
              : item.contractReference || item.tenderReference || "—"}
          </p>
          <p className="mt-0.5 max-w-52 truncate text-[11px] text-slate-500">
            {item.contractTitle || item.applicationPurpose || "—"}
          </p>
        </div>
      ),
    },
    {
      key: "parties",
      header: "Applicant / Beneficiary / Issuer",
      render: (item) => (
        <div>
          <p className="text-xs font-semibold text-slate-800">{item.applicant}</p>
          <p className="mt-0.5 max-w-56 truncate text-[11px] text-slate-500">
            Beneficiary: {item.beneficiary}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">Issuer: {item.bank}</p>
        </div>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      render: (item) => (
        <span className="font-mono text-xs font-semibold text-[#07182C]">
          {formatMoney(item.amount, item.currency)}
        </span>
      ),
    },
    {
      key: "validity",
      header: "Validity",
      render: (item) => {
        const days = item.remainingDays;
        return (
          <div className="text-xs">
            <p className="text-slate-700">
              {item.issueDate} → {item.expiryDate}
            </p>
            {days != null ? (
              <span
                className={`mt-0.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                  days < 0
                    ? "bg-rose-50 text-rose-700"
                    : days <= 30
                      ? "bg-amber-50 text-amber-700"
                      : "bg-emerald-50 text-emerald-700"
                }`}
              >
                <Clock3 className="size-3" />
                {days < 0 ? `Expired ${Math.abs(days)}d ago` : `${days}d remaining`}
              </span>
            ) : null}
          </div>
        );
      },
    },
  ];

  const totalPages = Math.max(1, Math.ceil(totalElements / pageSize));
  const detailBaseHref = portal === "admin" ? "/admin/guarantees/" : "/bank/guarantees/";
  const registryHref = portal === "admin" ? "/admin/guarantees" : "/bank/registry";

  const exportCsv = () => {
    const headers = [
      "Reference",
      "Product",
      "Contract/Tender Ref",
      "Applicant",
      "Beneficiary",
      "Issuer",
      "Amount",
      "Currency",
      "Issue Date",
      "Expiry Date",
      "Remaining Days",
      "Status",
    ];
    const csvRows = rows.map((g) =>
      [
        g.reference,
        g.productName ?? g.type,
        g.tenderReference ?? g.contractReference,
        g.applicant,
        g.beneficiary,
        g.bank,
        g.amount,
        g.currency,
        g.issueDate,
        g.expiryDate,
        g.remainingDays ?? "",
        g.status,
      ]
        .map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`)
        .join(","),
    );
    const blob = new Blob([[headers.join(","), ...csvRows].join("\n")], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ngelp-monitoring-${(normalizedProductCode ?? "all").toLowerCase()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    addToast("Export ready", `${rows.length} monitored guarantees exported.`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={productMeta?.title ?? activeProduct?.name ?? "All Guarantees Monitoring"}
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={exportCsv}>
              <Download className="size-4" />
              Export CSV
            </Button>
            <Link href={registryHref} className={buttonStyles("outline")}>
              <ShieldCheck className="size-4" />
              Open registry
            </Link>
          </div>
        }
      />

      {activeProduct || normalizedProductCode ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D5E1EE] bg-[#F8FAFC] px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded bg-[#093566] px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
              {normalizedProductCode}
            </span>
            {activeProduct ? (
              <>
                <span className="font-semibold text-[#07182C]">{activeProduct.name}</span>
                <span className="text-slate-500">
                  · Category: {activeProduct.category} · Arrangement:{" "}
                  {activeProduct.arrangement_type ?? "DIRECT"}
                </span>
              </>
            ) : null}
          </div>
          <Link
            href={portal === "admin" ? "/admin/monitoring" : "/bank/admin/monitoring"}
            className="font-semibold text-[#093566] hover:underline"
          >
            View all products →
          </Link>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Matching guarantees"
          value={String(totalElements)}
          icon={ShieldCheck}
          tone="navy"
          helper={normalizedProductCode ? "Filtered by product" : "Authorized portfolio"}
        />
        <StatCard
          label="Guarantees in force"
          value={String(byStatus.ACTIVE)}
          icon={Activity}
          tone="teal"
          helper="Active on current page"
        />
        <StatCard
          label="Active exposure"
          value={formatMoney(exposure, "ETB", true)}
          icon={Stamp}
          tone="amber"
          helper="Active + expiring soon"
        />
        <StatCard
          label="Expiring soon"
          value={String(byStatus.EXPIRING_SOON)}
          icon={AlertTriangle}
          tone="rose"
          helper="Requires renewal / release check"
        />
      </div>

      {!normalizedProductCode ? (
        <div className="grid gap-6 xl:grid-cols-2">
          <Card>
            <CardHeader title="Status distribution" />
            <CardContent className="p-6">
              <DonutChart
                data={donutData}
                centerLabel="Guarantees"
                centerValue={String(scopedForStats.length)}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader title="By guarantee product" />
            <CardContent className="p-6">
              <BarChart data={byType} />
            </CardContent>
          </Card>
        </div>
      ) : null}

      <Card className="overflow-hidden">
        <div className="grid gap-3 border-b border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2 lg:grid-cols-6">
          <Input
            aria-label="Search guarantees"
            placeholder="Search reference, applicant, beneficiary, tender/contract ref..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
            className="lg:col-span-2"
          />
          <Select
            aria-label="Filter by guarantee status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(0);
            }}
          >
            <option value="ALL">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="EXPIRING_SOON">Expiring Soon</option>
            <option value="CLAIM_PENDING">Claim Pending</option>
            <option value="DISPUTED">Disputed</option>
            <option value="DISCHARGED">Discharged</option>
            <option value="RELEASED">Released</option>
            <option value="EXPIRED">Expired</option>
          </Select>
          <Input
            type="date"
            aria-label="Issue date from"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(0);
            }}
          />
          <Input
            type="date"
            aria-label="Issue date to"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(0);
            }}
          />
          <Select
            aria-label="Sort guarantees"
            value={`${sortBy}:${sortDir}`}
            onChange={(e) => {
              const [col, dir] = e.target.value.split(":");
              setSortBy(col);
              setSortDir((dir as "ASC" | "DESC") ?? "DESC");
              setPage(0);
            }}
          >
            <option value="created_at:DESC">Newest first</option>
            <option value="expiry_date:ASC">Expiring soonest</option>
            <option value="amount:DESC">Highest amount</option>
            <option value="amount:ASC">Lowest amount</option>
            <option value="reference:ASC">Reference A–Z</option>
          </Select>
        </div>

        <DataTable
          rows={rows}
          columns={columns}
          getRowKey={(item) => item.id}
          onRowClick={(item) => router.push(detailBaseHref + encodeURIComponent(item.id))}
          empty={
            <EmptyState
              title={loading ? "Loading monitored guarantees..." : "No matching guarantees"}
              description={
                normalizedProductCode
                  ? `No authorized ${activeProduct?.name ?? normalizedProductCode} guarantees match these filters.`
                  : "No authorized guarantees match these filters."
              }
            />
          }
        />

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500">
          <span>
            Showing {rows.length} of {totalElements} guarantee(s) · Page {page + 1} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={page === 0 || loading}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              <ChevronLeft className="size-3.5" />
              Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={page + 1 >= totalPages || loading}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
              <ChevronRight className="size-3.5" />
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
