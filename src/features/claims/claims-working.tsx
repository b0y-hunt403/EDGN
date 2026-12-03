"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  ReceiptText,
  ShieldX,
  Stamp,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button, buttonStyles } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form-controls";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { DataTable, type DataColumn } from "@/components/shared/data-table";
import { DetailDrawer } from "@/components/shared/detail-drawer";
import { Timeline } from "@/components/shared/timeline";
import { EmptyState } from "@/components/shared/states";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tabs } from "@/components/ui/tabs";
import { ApiClient } from "@/lib/api-client";
import { config } from "@/config/runtime";
import { currentAccessToken } from "@/services/auth.service";
import { useDemo } from "@/store/demo-store";
import { formatMoney } from "@/lib/utils";
import type { Claim, ClaimStatus, TimelineEvent } from "@/types";

interface RemoteClaimRow {
  id: string;
  reference: string;
  guaranteeReference?: string;
  beneficiaryName?: string;
  claimantName?: string;
  applicantName?: string;
  issuerName?: string;
  amount?: number | string;
  currency?: string;
  reason?: string;
  submittedAt?: string;
  status?: string;
  productCode?: string | null;
  productName?: string | null;
}

interface ClaimListResponse {
  content: RemoteClaimRow[];
  totalElements: number;
  page: number;
  size: number;
}

function mapClaimRow(row: RemoteClaimRow): Claim {
  return {
    id: String(row.id),
    reference: String(row.reference),
    guaranteeReference: String(row.guaranteeReference ?? ""),
    beneficiary: String(row.beneficiaryName ?? row.claimantName ?? ""),
    beneficiaryId: "beneficiary",
    applicant: String(row.applicantName ?? ""),
    bank: String(row.issuerName ?? ""),
    bankId: "",
    amount: Number(row.amount ?? 0),
    currency: (String(row.currency ?? "ETB") as Claim["currency"]),
    reason: String(row.reason ?? ""),
    submittedDate: row.submittedAt
      ? new Date(String(row.submittedAt)).toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        })
      : "Recently",
    status: String(row.status ?? "SUBMITTED") as ClaimStatus,
    productCode: row.productCode ? String(row.productCode) : null,
    productName: row.productName ? String(row.productName) : null,
    assignedOfficer: "Issuer Claims Desk",
    dueDate: "Within 7 business days",
    documents: [],
    timeline: [],
  };
}

const statusCount = (items: Claim[], status: ClaimStatus) =>
  items.filter((item) => item.status === status).length;
const activeCount = (items: Claim[]) =>
  statusCount(items, "SUBMITTED") +
  statusCount(items, "UNDER_REVIEW") +
  statusCount(items, "DOCUMENT_VERIFICATION");

export function ClaimsWorking({ monitoring = false }: { monitoring?: boolean }) {
  const router = useRouter();
  const {
    role,
    claims: storeClaims,
    products,
    fetchClaimDetail,
    updateClaimStatus,
    addToast,
    busyAction,
  } = useDemo();

  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState<string>("all");
  const [status, setStatus] = useState("any");
  const [productCode, setProductCode] = useState("any");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [sortBy, setSortBy] = useState("submitted_at");
  const [sortDir, setSortDir] = useState<"DESC" | "ASC">("DESC");
  const [page, setPage] = useState(0);
  const pageSize = 12;

  const [remoteRows, setRemoteRows] = useState<Claim[] | null>(null);
  const [totalElements, setTotalElements] = useState<number>(0);
  const [loading, setLoading] = useState(false);

  const [inspectClaim, setInspectClaim] = useState<Claim | null>(null);
  const [inspectDetail, setInspectDetail] = useState<{
    decisions?: Array<{
      id: string;
      decision: string;
      reason: string;
      decision_reference: string;
      created_at: string;
    }>;
    settlements?: Array<{
      id: string;
      reference: string;
      payment_reference: string;
      payment_status: string;
      amount: string | number;
      currency: string;
      settlement_date: string;
      created_at: string;
    }>;
  } | null>(null);

  const fetchClaims = useCallback(async () => {
    setLoading(true);
    try {
      const client = new ApiClient({
        baseUrl: config.apiBaseUrl,
        getToken: currentAccessToken,
      });
      const params = new URLSearchParams();
      if (status !== "any") params.set("status", status);
      if (productCode !== "any") params.set("productCode", productCode);
      if (fromDate) params.set("from", fromDate);
      if (toDate) params.set("to", toDate);
      if (query.trim()) params.set("search", query.trim());
      params.set("sortBy", sortBy);
      params.set("sortDir", sortDir);
      params.set("page", String(page));
      params.set("size", String(pageSize));

      const res = await client.get<ClaimListResponse>(`/api/v1/claims?${params.toString()}`);
      setRemoteRows((res.content ?? []).map(mapClaimRow));
      setTotalElements(Number(res.totalElements ?? 0));
    } catch {
      setRemoteRows(null);
    } finally {
      setLoading(false);
    }
  }, [status, productCode, fromDate, toDate, query, sortBy, sortDir, page]);

  useEffect(() => {
    void fetchClaims();
  }, [fetchClaims]);

  const rows = useMemo(() => {
    const base = remoteRows ?? storeClaims;
    return base.filter((item) => {
      if (!remoteRows) {
        const needle = query.toLowerCase();
        const matchesQuery = [
          item.reference,
          item.guaranteeReference,
          item.beneficiary,
          item.applicant,
          item.bank,
          item.reason,
        ]
          .join(" ")
          .toLowerCase()
          .includes(needle);
        const matchesDropdown = status === "any" || item.status === status;
        const matchesProduct =
          productCode === "any" || item.productCode === productCode;
        if (!matchesQuery || !matchesDropdown || !matchesProduct) return false;
      }

      if (activeTab === "pending") {
        return (
          item.status === "SUBMITTED" ||
          item.status === "UNDER_REVIEW" ||
          item.status === "DOCUMENT_VERIFICATION"
        );
      }
      if (activeTab === "approved") {
        return (
          item.status === "APPROVED" ||
          item.status === "PARTIALLY_APPROVED" ||
          item.status === "PAYMENT_PENDING" ||
          item.status === "SETTLED"
        );
      }
      if (activeTab === "rejected") {
        return item.status === "REJECTED";
      }
      return true;
    });
  }, [remoteRows, storeClaims, query, status, productCode, activeTab]);

  const canActOnClaims =
    !monitoring &&
    ["bank-admin", "bank-maker", "bank-checker", "bank-approver"].includes(role);

  const openInspector = async (claim: Claim) => {
    setInspectClaim(claim);
    setInspectDetail(null);
    const detail = await fetchClaimDetail(claim.id);
    if (detail) {
      setInspectDetail(detail as typeof inspectDetail);
    }
  };

  const quickTransition = async (claim: Claim, nextStatus: ClaimStatus) => {
    try {
      await updateClaimStatus(claim.id, nextStatus);
      addToast("Claim updated", `${claim.reference} moved to ${nextStatus.replaceAll("_", " ")}.`);
      await fetchClaims();
      if (inspectClaim?.id === claim.id) {
        setInspectClaim({ ...claim, status: nextStatus });
      }
    } catch (cause) {
      addToast(
        "Action failed",
        cause instanceof Error ? cause.message : "Could not update claim.",
        "danger",
      );
    }
  };

  const detailBaseHref = monitoring ? "/admin/claims/" : "/bank/claims/";

  const columns: DataColumn<Claim>[] = [
    {
      key: "reference",
      header: "Claim",
      render: (item) => (
        <div>
          <div className="flex items-center gap-2">
            <p className="font-mono text-xs font-bold text-[#07182C]">{item.reference}</p>
            <StatusBadge status={item.status} />
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {item.guaranteeReference}
            {item.productName ? ` · ${item.productName}` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "beneficiary",
      header: "Parties & Institution",
      render: (item) => (
        <div>
          <p className="font-semibold text-slate-800">{item.beneficiary}</p>
          <p className="mt-0.5 max-w-64 truncate text-[11px] text-slate-500">
            {item.applicant} · {item.bank}
          </p>
        </div>
      ),
    },
    {
      key: "amount",
      header: "Claim Amount",
      render: (item) => (
        <div>
          <span className="font-mono text-xs font-semibold">{formatMoney(item.amount, item.currency)}</span>
          <p className="mt-0.5 text-[11px] text-slate-400">Lodged {item.submittedDate}</p>
        </div>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      render: (item) => (
        <div className="flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          <Button size="sm" variant="ghost" onClick={() => void openInspector(item)}>
            <Eye className="size-3.5" />
            Details
          </Button>
          {canActOnClaims && item.status === "SUBMITTED" ? (
            <Button
              size="sm"
              variant="outline"
              loading={busyAction === `claim-${item.id}`}
              onClick={() => void quickTransition(item, "UNDER_REVIEW")}
            >
              Start review
            </Button>
          ) : null}
          {canActOnClaims && item.status === "UNDER_REVIEW" ? (
            <Button
              size="sm"
              variant="outline"
              loading={busyAction === `claim-${item.id}`}
              onClick={() => void quickTransition(item, "DOCUMENT_VERIFICATION")}
            >
              Verify docs
            </Button>
          ) : null}
          <Link href={detailBaseHref + encodeURIComponent(item.id)} className={buttonStyles("outline", "sm")}>
            {canActOnClaims ? "Adjudicate" : "View"}
          </Link>
        </div>
      ),
    },
  ];

  const exportCsv = () => {
    const headers = [
      "Reference",
      "Guarantee",
      "Product",
      "Beneficiary",
      "Applicant",
      "Institution",
      "Amount",
      "Currency",
      "Status",
      "Submitted",
    ];
    const csvRows = rows.map((c) =>
      [
        c.reference,
        c.guaranteeReference,
        c.productName ?? "",
        c.beneficiary,
        c.applicant,
        c.bank,
        c.amount,
        c.currency,
        c.status,
        c.submittedDate,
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
    a.download = "ngelp-all-claims.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    addToast("Claims exported", `${rows.length} claim records downloaded as CSV.`);
  };

  const totalPages = Math.max(1, Math.ceil((remoteRows ? totalElements : rows.length) / pageSize));

  const inspectTimeline: TimelineEvent[] = useMemo(() => {
    if (!inspectClaim) return [];
    const items: TimelineEvent[] = [
      ...(inspectDetail?.settlements ?? []).map((s) => ({
        id: `settle-${s.id}`,
        title: `Settlement ${s.payment_status}: ${s.reference}`,
        description: `Payment ref ${s.payment_reference} · ${s.currency} ${formatMoney(Number(s.amount))}`,
        date: s.settlement_date || s.created_at.slice(0, 10),
        actor: "Issuer Settlement Desk",
        tone: (s.payment_status === "SETTLED" ? "success" : "neutral") as TimelineEvent["tone"],
      })),
      ...(inspectDetail?.decisions ?? []).map((d) => ({
        id: `dec-${d.id}`,
        title: `${d.decision.replaceAll("_", " ")} (${d.decision_reference})`,
        description: d.reason,
        date: d.created_at.slice(0, 10),
        actor: "Issuer Adjudication",
        tone: (d.decision === "REJECTED" ? "danger" : "success") as TimelineEvent["tone"],
      })),
      {
        id: `submitted-${inspectClaim.id}`,
        title: `Claim submitted (${inspectClaim.reference})`,
        description: inspectClaim.reason,
        date: inspectClaim.submittedDate,
        actor: inspectClaim.beneficiary || "Beneficiary",
        tone: "neutral",
      },
    ];
    return items;
  }, [inspectClaim, inspectDetail]);

  return (
    <>
      <PageHeader
        title="All Claims"
        actions={
          <Button variant="outline" onClick={exportCsv}>
            <Download className="size-4" />
            Export register
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Active & awaiting review"
          value={String(activeCount(storeClaims))}
          icon={ReceiptText}
          tone="amber"
          helper="Submitted / under review / doc check"
        />
        <StatCard
          label="Approved / payment pending"
          value={String(
            statusCount(storeClaims, "APPROVED") +
              statusCount(storeClaims, "PARTIALLY_APPROVED") +
              statusCount(storeClaims, "PAYMENT_PENDING"),
          )}
          icon={BadgeCheck}
          tone="navy"
        />
        <StatCard
          label="Settled"
          value={String(statusCount(storeClaims, "SETTLED"))}
          icon={Stamp}
          tone="teal"
        />
        <StatCard
          label="Rejected"
          value={String(statusCount(storeClaims, "REJECTED"))}
          icon={ShieldX}
          tone="rose"
        />
      </div>

      <div className="mt-6">
        <Tabs
          value={activeTab}
          onValueChange={(val) => {
            setActiveTab(val);
            setPage(0);
          }}
          tabs={[
            { value: "all", label: `All Claims (${storeClaims.length})` },
            { value: "pending", label: `Awaiting Decision (${activeCount(storeClaims)})` },
            {
              value: "approved",
              label: `Approved & Settled (${
                statusCount(storeClaims, "APPROVED") +
                statusCount(storeClaims, "PARTIALLY_APPROVED") +
                statusCount(storeClaims, "PAYMENT_PENDING") +
                statusCount(storeClaims, "SETTLED")
              })`,
            },
            { value: "rejected", label: `Rejected (${statusCount(storeClaims, "REJECTED")})` },
          ]}
        />
      </div>

      <Card className="mt-3 overflow-hidden">
        <div className="grid gap-3 border-b border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2 lg:grid-cols-6">
          <Input
            aria-label="Search claims"
            placeholder="Search claim ref, guarantee ref, applicant, beneficiary..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
            className="lg:col-span-2"
          />
          <Select
            aria-label="Filter by claim status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(0);
            }}
          >
            <option value="any">All statuses</option>
            <option value="SUBMITTED">Submitted</option>
            <option value="UNDER_REVIEW">Under Review</option>
            <option value="DOCUMENT_VERIFICATION">Document Verification</option>
            <option value="APPROVED">Approved</option>
            <option value="PARTIALLY_APPROVED">Partially Approved</option>
            <option value="PAYMENT_PENDING">Payment Pending</option>
            <option value="SETTLED">Settled</option>
            <option value="REJECTED">Rejected</option>
          </Select>
          <Select
            aria-label="Filter by guarantee product"
            value={productCode}
            onChange={(e) => {
              setProductCode(e.target.value);
              setPage(0);
            }}
          >
            <option value="any">All guarantee products</option>
            {products.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </Select>
          <Input
            type="date"
            aria-label="From date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(0);
            }}
          />
          <div className="flex items-center gap-2">
            <Input
              type="date"
              aria-label="To date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(0);
              }}
            />
            <Select
              aria-label="Sort claims"
              value={`${sortBy}:${sortDir}`}
              onChange={(e) => {
                const [col, dir] = e.target.value.split(":");
                setSortBy(col);
                setSortDir((dir as "ASC" | "DESC") ?? "DESC");
                setPage(0);
              }}
            >
              <option value="submitted_at:DESC">Newest first</option>
              <option value="submitted_at:ASC">Oldest first</option>
              <option value="amount:DESC">Highest amount</option>
              <option value="amount:ASC">Lowest amount</option>
              <option value="reference:ASC">Reference A–Z</option>
              <option value="status:ASC">Status A–Z</option>
            </Select>
          </div>
        </div>

        <DataTable
          rows={rows}
          columns={columns}
          getRowKey={(item) => item.id}
          onRowClick={(item) => router.push(detailBaseHref + encodeURIComponent(item.id))}
          empty={
            <EmptyState
              title={loading ? "Loading claims..." : "No claims found"}
              description="No claims match the current search, status, product, or date filters."
            />
          }
        />

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500">
          <span>
            Showing {rows.length} of {remoteRows ? totalElements : rows.length} claim(s) · Page{" "}
            {page + 1} of {totalPages}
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

      <DetailDrawer
        open={inspectClaim !== null}
        onClose={() => setInspectClaim(null)}
        title={inspectClaim ? `Claim ${inspectClaim.reference}` : "Claim details"}
        description={
          inspectClaim
            ? `${inspectClaim.guaranteeReference} · ${inspectClaim.productName ?? "Guarantee Claim"}`
            : undefined
        }
        size="lg"
        footer={
          inspectClaim ? (
            <div className="flex w-full items-center justify-between gap-2">
              <Button variant="outline" onClick={() => setInspectClaim(null)}>
                Close
              </Button>
              <Link
                href={detailBaseHref + encodeURIComponent(inspectClaim.id)}
                className={buttonStyles("primary")}
              >
                Open full claim workflow
                <ArrowRight className="size-4" />
              </Link>
            </div>
          ) : undefined
        }
      >
        {inspectClaim ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div>
                <p className="text-xs text-slate-500">Claim Amount</p>
                <p className="font-mono text-lg font-bold text-[#07182C]">
                  {formatMoney(inspectClaim.amount, inspectClaim.currency)}
                </p>
              </div>
              <StatusBadge status={inspectClaim.status} />
            </div>

            <div className="grid gap-3 text-xs sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-slate-400">Beneficiary (Claimant)</p>
                <p className="mt-1 font-semibold text-slate-800">{inspectClaim.beneficiary}</p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-slate-400">Applicant / Contractor</p>
                <p className="mt-1 font-semibold text-slate-800">{inspectClaim.applicant}</p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-slate-400">Issuing Institution</p>
                <p className="mt-1 font-semibold text-slate-800">{inspectClaim.bank}</p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-slate-400">Submitted Date</p>
                <p className="mt-1 font-semibold text-slate-800">{inspectClaim.submittedDate}</p>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 p-3 text-xs">
              <p className="text-slate-400">Demand Reason</p>
              <p className="mt-1 leading-5 text-slate-700">{inspectClaim.reason}</p>
            </div>

            <div>
              <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
                Claim History & Audit Timeline
              </h3>
              <Timeline events={inspectTimeline} />
            </div>
          </div>
        ) : null}
      </DetailDrawer>
    </>
  );
}
