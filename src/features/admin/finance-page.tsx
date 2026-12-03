"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Download,
  FileClock,
  GitBranch,
  Landmark,
  Plus,
  ReceiptText,
  RefreshCw,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { DataTable, type DataColumn } from "@/components/shared/data-table";
import { DetailDrawer } from "@/components/shared/detail-drawer";
import { EmptyState } from "@/components/shared/states";
import { StatusBadge } from "@/components/ui/status-badge";
import { Field, Input, Select, Textarea } from "@/components/ui/form-controls";
import { ApiClient } from "@/lib/api-client";
import { config } from "@/config/runtime";
import { currentAccessToken } from "@/services/auth.service";
import { useDemo } from "@/store/demo-store";
import { formatMoney } from "@/lib/utils";

export type FinanceView =
  | "overview"
  | "transactions"
  | "registration-fees"
  | "service-fees"
  | "processing-fees"
  | "tariffs"
  | "refunds"
  | "settlements"
  | "reconciliation"
  | "reports";

interface FinanceDashboard {
  kpis: {
    grossCollections: number;
    netPlatformRevenue: number;
    totalPlatformRevenue: number;
    registrationFeesTotal: number;
    serviceFeesTotal: number;
    processingFeesTotal: number;
    taxTotal: number;
    totalRefunds: number;
    settlementsReceivedTotal: number;
    outstandingSettlementBalance: number;
    pendingTransactionsCount: number;
    failedTransactionsCount: number;
    reconciliationDiscrepanciesCount: number;
  };
  feesByCategory: Record<string, { count: number; total: number }>;
  revenueBoundaryNote: string;
  note: string;
}

interface FeeTransactionRow {
  id: string;
  reference: string;
  institutionId: string;
  institutionName: string;
  institutionCode: string;
  guaranteeReference: string | null;
  productName: string | null;
  feeType: string;
  feeCategory: string;
  amount: number;
  taxAmount: number;
  currency: string;
  status: string;
  tariffCode: string | null;
  tariffVersion: number | null;
  paymentChannel: string | null;
  paymentReference: string | null;
  reconciliationStatus: string;
  confirmedAt: string | null;
  createdAt: string;
}

interface TariffRow {
  id: string;
  code: string;
  name: string;
  versionNo: number;
  productCode: string | null;
  institutionType: string | null;
  feeType: string;
  calculation: string;
  ratePercent: number | null;
  flatAmount: number | null;
  minAmount: number | null;
  maxAmount: number | null;
  taxRatePercent: number;
  currency: string;
  status: string;
  effectiveFrom: string;
  effectiveTo: string | null;
}

interface RefundRow {
  id: string;
  reference: string;
  institutionName: string;
  feeReference: string | null;
  invoiceNumber: string | null;
  settlementReference: string | null;
  refundType: string;
  amount: number;
  currency: string;
  reason: string;
  evidenceRef: string | null;
  status: string;
  requestedByName: string | null;
  approvedByName: string | null;
  createdAt: string;
}

interface SettlementRow {
  id: string;
  reference: string;
  invoiceId: string;
  invoiceNumber: string | null;
  institutionName: string | null;
  amount: number;
  currency: string;
  paymentReference: string;
  paymentMethod: string;
  status: string;
  recordedByName: string | null;
  verifiedByName: string | null;
  createdAt: string;
}

interface InvoiceRow {
  id: string;
  invoiceNumber: string;
  institutionId: string;
  institutionName: string | null;
  periodMonth: string;
  currency: string;
  totalAmount: number;
  amountPaid: number;
  outstandingAmount: number;
  status: string;
}

interface ReconciliationData {
  byInstitution: Array<{
    institutionId: string;
    institutionName: string;
    institutionCode: string;
    expectedTotal: number;
    receivedTotal: number;
    outstandingTotal: number;
    overdueInvoices: number;
  }>;
  discrepancies: Array<{
    id: string;
    institution_name: string;
    guarantee_reference: string | null;
    discrepancy_type: string;
    expected_amount: string | number;
    actual_amount: string | number;
    resolution_status: string;
    notes: string | null;
  }>;
}

function formatDateTime(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

const DEFAULT_CATEGORY_FOR_VIEW: Record<string, string> = {
  "registration-fees": "INSTITUTION_REGISTRATION_FEE",
  "service-fees": "PLATFORM_SERVICE_FEE",
  "processing-fees": "GUARANTEE_PROCESSING_FEE",
};

export function FinancePage({ view = "overview" }: { view?: FinanceView }) {
  const { activeIssuers, activeBeneficiaries, products, addToast } = useDemo();
  const institutions = useMemo(
    () => [...activeIssuers, ...activeBeneficiaries],
    [activeIssuers, activeBeneficiaries],
  );

  const client = useMemo(
    () =>
      new ApiClient({
        baseUrl: config.apiBaseUrl,
        getToken: currentAccessToken,
      }),
    [],
  );

  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const [dashboard, setDashboard] = useState<FinanceDashboard | null>(null);
  const [transactions, setTransactions] = useState<FeeTransactionRow[]>([]);
  const [txTotal, setTxTotal] = useState(0);
  const [tariffs, setTariffs] = useState<TariffRow[]>([]);
  const [refunds, setRefunds] = useState<RefundRow[]>([]);
  const [settlements, setSettlements] = useState<SettlementRow[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [recon, setRecon] = useState<ReconciliationData | null>(null);

  const [txSearch, setTxSearch] = useState("");
  const [txStatus, setTxStatus] = useState("ALL");
  const [txCategory, setTxCategory] = useState(DEFAULT_CATEGORY_FOR_VIEW[view] ?? "ALL");

  useEffect(() => {
    setTxCategory(DEFAULT_CATEGORY_FOR_VIEW[view] ?? "ALL");
  }, [view]);

  const [txOpen, setTxOpen] = useState(false);
  const [txForm, setTxForm] = useState({
    institutionId: "",
    feeType: "PLATFORM_SERVICE_FEE",
    amount: "",
    taxAmount: "0",
    paymentChannel: "BANK_TRANSFER",
    paymentReference: "",
    note: "",
  });

  const [tariffOpen, setTariffOpen] = useState(false);
  const [tariffForm, setTariffForm] = useState({
    code: "",
    name: "",
    feeType: "PLATFORM_SERVICE_FEE",
    calculation: "FLAT",
    flatAmount: "",
    ratePercent: "",
    minAmount: "",
    maxAmount: "",
    taxRatePercent: "15",
    productCode: "",
    effectiveFrom: new Date().toISOString().slice(0, 10),
    effectiveTo: "",
    changeNote: "",
  });

  const [refundOpen, setRefundOpen] = useState(false);
  const [refundForm, setRefundForm] = useState({
    feeRecordId: "",
    refundType: "REFUND" as "REFUND" | "REVERSAL",
    amount: "",
    reason: "",
    evidenceRef: "",
  });

  const [reportType, setReportType] = useState("MONTHLY");
  const [reportFrom, setReportFrom] = useState("");
  const [reportTo, setReportTo] = useState("");
  const [reportData, setReportData] = useState<{
    reportType: string;
    totalRows: number;
    rows: Array<Record<string, unknown>>;
    csv: string;
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (view === "overview") {
        const res = await client.get<FinanceDashboard>("/api/v1/billing/dashboard");
        setDashboard(res);
      } else if (
        ["transactions", "registration-fees", "service-fees", "processing-fees"].includes(view)
      ) {
        const params = new URLSearchParams();
        if (txCategory !== "ALL") params.set("category", txCategory);
        if (txStatus !== "ALL") params.set("status", txStatus);
        if (txSearch.trim()) params.set("search", txSearch.trim());
        const res = await client.get<{ content: FeeTransactionRow[]; totalElements: number }>(
          `/api/v1/billing/transactions?${params.toString()}`,
        );
        setTransactions(res.content ?? []);
        setTxTotal(Number(res.totalElements ?? 0));
      } else if (view === "tariffs") {
        const res = await client.get<{ content: TariffRow[] }>("/api/v1/billing/tariffs");
        setTariffs(res.content ?? []);
      } else if (view === "refunds") {
        const [refRes, txRes] = await Promise.all([
          client.get<{ content: RefundRow[] }>("/api/v1/billing/refunds"),
          client.get<{ content: FeeTransactionRow[] }>("/api/v1/billing/transactions?size=100"),
        ]);
        setRefunds(refRes.content ?? []);
        setTransactions(txRes.content ?? []);
      } else if (view === "settlements") {
        const [setRes, invRes] = await Promise.all([
          client.get<{ content: SettlementRow[] }>("/api/v1/billing/settlements"),
          client.get<{ content: InvoiceRow[] }>("/api/v1/billing/invoices"),
        ]);
        setSettlements(setRes.content ?? []);
        setInvoices(invRes.content ?? []);
      } else if (view === "reconciliation") {
        const res = await client.get<ReconciliationData>("/api/v1/billing/reconciliation");
        setRecon(res);
      } else if (view === "reports") {
        const params = new URLSearchParams({ reportType, format: "json" });
        if (reportFrom) params.set("from", reportFrom);
        if (reportTo) params.set("to", reportTo);
        const res = await client.get<typeof reportData>(`/api/v1/billing/reports?${params.toString()}`);
        setReportData(res);
      }
    } catch (cause) {
      addToast(
        "Finance load failed",
        cause instanceof Error ? cause.message : "Could not load financial records.",
        "danger",
      );
    } finally {
      setLoading(false);
    }
  }, [client, view, txCategory, txStatus, txSearch, reportType, reportFrom, reportTo, addToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const createFeeTransaction = async () => {
    const instId = txForm.institutionId || institutions[0]?.id;
    const amount = Number(txForm.amount);
    if (!instId || !(amount > 0)) return;
    setBusy("tx");
    try {
      await client.post("/api/v1/billing/transactions", {
        institutionId: instId,
        feeType: txForm.feeType,
        amount,
        taxAmount: Number(txForm.taxAmount || 0),
        paymentChannel: txForm.paymentChannel || undefined,
        paymentReference: txForm.paymentReference || undefined,
        note: txForm.note || undefined,
      });
      addToast("Fee transaction recorded", "Appended to immutable platform billing ledger.");
      setTxOpen(false);
      await loadData();
    } catch (cause) {
      addToast("Record failed", cause instanceof Error ? cause.message : "Failed", "danger");
    } finally {
      setBusy(null);
    }
  };

  const createTariff = async () => {
    setBusy("tariff");
    try {
      await client.post("/api/v1/billing/tariffs", {
        code: tariffForm.code.trim().toUpperCase(),
        name: tariffForm.name.trim(),
        feeType: tariffForm.feeType,
        calculation: tariffForm.calculation,
        flatAmount: tariffForm.calculation === "FLAT" ? Number(tariffForm.flatAmount) : undefined,
        ratePercent: tariffForm.calculation !== "FLAT" ? Number(tariffForm.ratePercent) : undefined,
        minAmount: tariffForm.minAmount ? Number(tariffForm.minAmount) : undefined,
        maxAmount: tariffForm.maxAmount ? Number(tariffForm.maxAmount) : undefined,
        taxRatePercent: tariffForm.taxRatePercent ? Number(tariffForm.taxRatePercent) : 0,
        productCode: tariffForm.productCode || undefined,
        effectiveFrom: tariffForm.effectiveFrom || undefined,
        effectiveTo: tariffForm.effectiveTo || undefined,
        changeNote: tariffForm.changeNote || undefined,
      });
      addToast("Tariff version created", "Submitted for approval with historical version preserved.");
      setTariffOpen(false);
      await loadData();
    } catch (cause) {
      addToast("Tariff creation failed", cause instanceof Error ? cause.message : "Failed", "danger");
    } finally {
      setBusy(null);
    }
  };

  const decideTariff = async (id: string, decision: "APPROVE" | "REJECT") => {
    setBusy(`tariff-${id}`);
    try {
      await client.post(`/api/v1/billing/tariffs/${encodeURIComponent(id)}/decision`, {
        decision,
        reason: decision === "APPROVE" ? "Approved by System Finance Manager" : "Rejected in tariff review",
      });
      addToast(`Tariff ${decision.toLowerCase()}d`, "Tariff schedule updated.");
      await loadData();
    } catch (cause) {
      addToast("Decision failed", cause instanceof Error ? cause.message : "Failed", "danger");
    } finally {
      setBusy(null);
    }
  };

  const retireTariff = async (id: string) => {
    setBusy(`retire-${id}`);
    try {
      await client.patch(`/api/v1/billing/tariffs/${encodeURIComponent(id)}/retire`, {});
      addToast("Tariff retired", "Historical version preserved for past transactions.");
      await loadData();
    } catch (cause) {
      addToast("Retire failed", cause instanceof Error ? cause.message : "Failed", "danger");
    } finally {
      setBusy(null);
    }
  };

  const createRefund = async () => {
    const amount = Number(refundForm.amount);
    if (!refundForm.feeRecordId || !(amount > 0) || refundForm.reason.trim().length < 5) return;
    setBusy("refund");
    try {
      await client.post("/api/v1/billing/refunds", {
        feeRecordId: refundForm.feeRecordId,
        refundType: refundForm.refundType,
        amount,
        reason: refundForm.reason.trim(),
        evidenceRef: refundForm.evidenceRef.trim() || undefined,
        idempotencyKey: `ref-${refundForm.feeRecordId}-${Date.now()}`,
      });
      addToast("Refund/reversal requested", "Original transaction preserved; awaiting authorization.");
      setRefundOpen(false);
      await loadData();
    } catch (cause) {
      addToast("Refund request failed", cause instanceof Error ? cause.message : "Failed", "danger");
    } finally {
      setBusy(null);
    }
  };

  const decideRefund = async (id: string, decision: "APPROVE" | "REJECT") => {
    setBusy(`refund-${id}`);
    try {
      await client.post(`/api/v1/billing/refunds/${encodeURIComponent(id)}/decision`, {
        decision,
        note: `${decision}D via Finance Console`,
      });
      addToast(`Refund ${decision.toLowerCase()}d`, "Ledger and audit entries recorded.");
      await loadData();
    } catch (cause) {
      addToast("Refund decision failed", cause instanceof Error ? cause.message : "Failed", "danger");
    } finally {
      setBusy(null);
    }
  };

  const verifyOrSettle = async (id: string, action: "verify" | "settle") => {
    setBusy(`settle-${id}`);
    try {
      await client.post(`/api/v1/billing/settlements/${encodeURIComponent(id)}/${action}`, {
        note: `${action.toUpperCase()}D via System Finance Manager console`,
      });
      addToast(`Settlement ${action}d`, "Settlement status updated.");
      await loadData();
    } catch (cause) {
      addToast("Settlement action failed", cause instanceof Error ? cause.message : "Failed", "danger");
    } finally {
      setBusy(null);
    }
  };

  const downloadReportCsv = () => {
    if (!reportData?.csv) return;
    const blob = new Blob([reportData.csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ngelp-finance-${reportType.toLowerCase()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    addToast("Financial report exported", `${reportData.totalRows} row(s) downloaded.`);
  };

  const txColumns: DataColumn<FeeTransactionRow>[] = [
    {
      key: "reference",
      header: "Transaction",
      render: (r) => (
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold text-[#07182C]">{r.reference}</span>
            <StatusBadge status={r.status} />
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {r.feeCategory.replaceAll("_", " ")}
            {r.tariffCode ? ` · Tariff ${r.tariffCode} v${r.tariffVersion ?? 1}` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "institution",
      header: "Institution & Guarantee",
      render: (r) => (
        <div className="text-xs">
          <p className="font-semibold text-slate-800">{r.institutionName}</p>
          <p className="text-[11px] text-slate-500">
            {r.guaranteeReference ?? "Platform-level assessment"}
            {r.productName ? ` · ${r.productName}` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "amount",
      header: "Amount & Tax",
      render: (r) => (
        <div className="text-xs">
          <p className="font-mono font-semibold text-[#07182C]">{formatMoney(r.amount, r.currency)}</p>
          <p className="text-[11px] text-slate-400">Tax: {formatMoney(r.taxAmount, r.currency)}</p>
        </div>
      ),
    },
    {
      key: "recon",
      header: "Channel & Recon",
      render: (r) => (
        <div className="text-xs">
          <StatusBadge status={r.reconciliationStatus} />
          <p className="mt-0.5 text-[11px] text-slate-400">
            {r.paymentChannel ?? "MANUAL"} · {formatDateTime(r.createdAt)}
          </p>
        </div>
      ),
    },
  ];

  const titleByView: Record<FinanceView, string> = {
    overview: "System Finance Manager Dashboard",
    transactions: "Financial Transactions",
    "registration-fees": "Registration Fees",
    "service-fees": "Platform Service Fees",
    "processing-fees": "Guarantee Processing Fees",
    tariffs: "Tariff Management",
    refunds: "Refunds & Reversals",
    settlements: "Bank-to-Platform Settlements & Invoices",
    reconciliation: "Financial Reconciliation & Discrepancies",
    reports: "Exportable Financial Reports",
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={titleByView[view]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => void loadData()} loading={loading}>
              <RefreshCw className="size-4" />
              Refresh
            </Button>
            {["transactions", "registration-fees", "service-fees", "processing-fees"].includes(view) ? (
              <Button onClick={() => setTxOpen(true)}>
                <Plus className="size-4" />
                Record platform fee
              </Button>
            ) : null}
            {view === "tariffs" ? (
              <Button onClick={() => setTariffOpen(true)}>
                <Plus className="size-4" />
                New tariff version
              </Button>
            ) : null}
            {view === "refunds" ? (
              <Button onClick={() => setRefundOpen(true)}>
                <Plus className="size-4" />
                Request refund / reversal
              </Button>
            ) : null}
          </div>
        }
      />

      {view === "overview" && dashboard ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Gross collections"
              value={formatMoney(dashboard.kpis.grossCollections, "ETB", true)}
              icon={Banknote}
              tone="navy"
              helper={`Net platform revenue: ${formatMoney(dashboard.kpis.netPlatformRevenue, "ETB", true)}`}
            />
            <StatCard
              label="Settlements received"
              value={formatMoney(dashboard.kpis.settlementsReceivedTotal, "ETB", true)}
              icon={Landmark}
              tone="teal"
              helper={`Outstanding: ${formatMoney(dashboard.kpis.outstandingSettlementBalance, "ETB", true)}`}
            />
            <StatCard
              label="Refunds processed"
              value={formatMoney(dashboard.kpis.totalRefunds, "ETB", true)}
              icon={FileClock}
              tone="amber"
              helper={`Taxes: ${formatMoney(dashboard.kpis.taxTotal, "ETB", true)}`}
            />
            <StatCard
              label="Discrepancies / Pending"
              value={String(dashboard.kpis.reconciliationDiscrepanciesCount)}
              icon={AlertTriangle}
              tone="rose"
              helper={`${dashboard.kpis.pendingTransactionsCount} pending · ${dashboard.kpis.failedTransactionsCount} failed`}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardContent className="p-5">
                <p className="text-xs text-slate-500">Registration Fees</p>
                <p className="mt-1 font-mono text-lg font-bold text-[#07182C]">
                  {formatMoney(dashboard.kpis.registrationFeesTotal)}
                </p>
                <Link href="/admin/finance/registration-fees" className="mt-2 inline-block text-xs font-semibold text-[#093566] hover:underline">
                  Inspect registration fees →
                </Link>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="text-xs text-slate-500">Platform Service Fees</p>
                <p className="mt-1 font-mono text-lg font-bold text-[#07182C]">
                  {formatMoney(dashboard.kpis.serviceFeesTotal)}
                </p>
                <Link href="/admin/finance/service-fees" className="mt-2 inline-block text-xs font-semibold text-[#093566] hover:underline">
                  Inspect service fees →
                </Link>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="text-xs text-slate-500">Guarantee Processing & Commissions</p>
                <p className="mt-1 font-mono text-lg font-bold text-[#07182C]">
                  {formatMoney(dashboard.kpis.processingFeesTotal)}
                </p>
                <Link href="/admin/finance/processing-fees" className="mt-2 inline-block text-xs font-semibold text-[#093566] hover:underline">
                  Inspect processing fees →
                </Link>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader title="Revenue Breakdown by Platform Fee Category" />
            <CardContent className="divide-y divide-slate-100 p-0">
              {Object.entries(dashboard.feesByCategory).length === 0 ? (
                <p className="p-5 text-xs text-slate-500">No platform fee transactions recorded yet.</p>
              ) : (
                Object.entries(dashboard.feesByCategory).map(([cat, info]) => (
                  <div key={cat} className="flex items-center justify-between px-5 py-3 text-xs">
                    <div>
                      <p className="font-semibold text-slate-800">{cat.replaceAll("_", " ")}</p>
                      <p className="text-[11px] text-slate-500">{info.count} transaction(s)</p>
                    </div>
                    <span className="font-mono font-semibold text-[#07182C]">{formatMoney(info.total)}</span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </>
      ) : null}

      {["transactions", "registration-fees", "service-fees", "processing-fees"].includes(view) ? (
        <Card className="overflow-hidden">
          <div className="grid gap-3 border-b border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-3">
            <Input
              placeholder="Search ref, institution, guarantee ref..."
              value={txSearch}
              onChange={(e) => setTxSearch(e.target.value)}
            />
            <Select value={txCategory} onChange={(e) => setTxCategory(e.target.value)}>
              <option value="ALL">All fee categories</option>
              <option value="INSTITUTION_REGISTRATION_FEE">Institution Registration Fee</option>
              <option value="APPLICANT_REGISTRATION_FEE">Applicant Registration Fee</option>
              <option value="PLATFORM_SERVICE_FEE">Platform Service Fee</option>
              <option value="GUARANTEE_PROCESSING_FEE">Guarantee Processing Fee</option>
              <option value="ISSUANCE_EXCHANGE_FEE">Issuance Exchange Fee</option>
              <option value="PLATFORM_COMMISSION">Platform Commission</option>
              <option value="VERIFICATION_FEE">Verification Fee</option>
            </Select>
            <Select value={txStatus} onChange={(e) => setTxStatus(e.target.value)}>
              <option value="ALL">All statuses</option>
              <option value="PENDING">Pending</option>
              <option value="INVOICED">Invoiced</option>
              <option value="SETTLED">Settled</option>
              <option value="WAIVED">Waived</option>
            </Select>
          </div>
          <DataTable
            rows={transactions}
            columns={txColumns}
            getRowKey={(r) => r.id}
            empty={<EmptyState title="No fee transactions found" description="No platform fee records match the selected filters." />}
          />
          <div className="border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500">
            Showing {transactions.length} of {txTotal} platform fee transaction(s)
          </div>
        </Card>
      ) : null}

      {view === "tariffs" ? (
        <Card className="overflow-hidden">
          <DataTable
            rows={tariffs}
            getRowKey={(t) => t.id}
            columns={[
              {
                key: "code",
                header: "Tariff & Version",
                render: (t) => (
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#07182C]">
                        {t.code} v{t.versionNo}
                      </span>
                      <StatusBadge status={t.status} />
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">{t.name}</p>
                  </div>
                ),
              },
              {
                key: "rate",
                header: "Rate / Charge",
                render: (t) => (
                  <div className="text-xs">
                    <p className="font-mono font-semibold text-slate-800">
                      {t.calculation === "FLAT"
                        ? formatMoney(t.flatAmount ?? 0, t.currency)
                        : `${t.ratePercent ?? 0}%`}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {t.feeType.replaceAll("_", " ")} · Tax {t.taxRatePercent}%
                    </p>
                  </div>
                ),
              },
              {
                key: "effective",
                header: "Effective Window",
                render: (t) => (
                  <span className="text-xs text-slate-600">
                    {formatDateTime(t.effectiveFrom)} → {t.effectiveTo ? formatDateTime(t.effectiveTo) : "Open"}
                  </span>
                ),
              },
              {
                key: "actions",
                header: "Approval Controls",
                render: (t) => (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {t.status === "PENDING_APPROVAL" ? (
                      <>
                        <Button size="sm" loading={busy === `tariff-${t.id}`} onClick={() => void decideTariff(t.id, "APPROVE")}>
                          Approve
                        </Button>
                        <Button size="sm" variant="outline" loading={busy === `tariff-${t.id}`} onClick={() => void decideTariff(t.id, "REJECT")}>
                          Reject
                        </Button>
                      </>
                    ) : null}
                    {t.status === "ACTIVE" ? (
                      <Button size="sm" variant="outline" loading={busy === `retire-${t.id}`} onClick={() => void retireTariff(t.id)}>
                        Retire
                      </Button>
                    ) : null}
                  </div>
                ),
              },
            ]}
            empty={<EmptyState title="No tariffs configured" description="Create a versioned platform tariff schedule." />}
          />
        </Card>
      ) : null}

      {view === "refunds" ? (
        <Card className="overflow-hidden">
          <DataTable
            rows={refunds}
            getRowKey={(r) => r.id}
            columns={[
              {
                key: "ref",
                header: "Refund / Reversal",
                render: (r) => (
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#07182C]">{r.reference}</span>
                      <StatusBadge status={r.status} />
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {r.refundType} · Source: {r.feeReference ?? r.invoiceNumber ?? r.settlementReference ?? "—"}
                    </p>
                  </div>
                ),
              },
              {
                key: "inst",
                header: "Institution & Reason",
                render: (r) => (
                  <div className="text-xs">
                    <p className="font-semibold text-slate-800">{r.institutionName}</p>
                    <p className="max-w-72 truncate text-[11px] text-slate-500">{r.reason}</p>
                  </div>
                ),
              },
              {
                key: "amount",
                header: "Amount",
                render: (r) => <span className="font-mono text-xs font-semibold">{formatMoney(r.amount, r.currency)}</span>,
              },
              {
                key: "actions",
                header: "Authorization",
                render: (r) =>
                  r.status === "REQUESTED" ? (
                    <div className="flex gap-1.5">
                      <Button size="sm" loading={busy === `refund-${r.id}`} onClick={() => void decideRefund(r.id, "APPROVE")}>
                        Approve
                      </Button>
                      <Button size="sm" variant="outline" loading={busy === `refund-${r.id}`} onClick={() => void decideRefund(r.id, "REJECT")}>
                        Reject
                      </Button>
                    </div>
                  ) : (
                    <span className="text-xs text-slate-500">{r.approvedByName ?? "Processed"}</span>
                  ),
              },
            ]}
            empty={<EmptyState title="No refunds or reversals" description="Immutable refund and reversal entries appear here." />}
          />
        </Card>
      ) : null}

      {view === "settlements" ? (
        <div className="space-y-6">
          <Card className="overflow-hidden">
            <CardHeader title="Bank-to-Platform Settlement Records" />
            <DataTable
              rows={settlements}
              getRowKey={(s) => s.id}
              columns={[
                {
                  key: "ref",
                  header: "Settlement",
                  render: (s) => (
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#07182C]">{s.reference}</span>
                        <StatusBadge status={s.status} />
                      </div>
                      <p className="text-[11px] text-slate-500">Invoice: {s.invoiceNumber ?? "—"}</p>
                    </div>
                  ),
                },
                {
                  key: "inst",
                  header: "Institution & Channel",
                  render: (s) => (
                    <div className="text-xs">
                      <p className="font-semibold text-slate-800">{s.institutionName ?? "—"}</p>
                      <p className="text-[11px] text-slate-500">
                        {s.paymentMethod} · Ref: {s.paymentReference}
                      </p>
                    </div>
                  ),
                },
                {
                  key: "amount",
                  header: "Amount",
                  render: (s) => <span className="font-mono text-xs font-semibold">{formatMoney(s.amount, s.currency)}</span>,
                },
                {
                  key: "actions",
                  header: "Verification",
                  render: (s) => (
                    <div className="flex gap-1.5">
                      {s.status === "RECORDED" ? (
                        <Button size="sm" variant="outline" loading={busy === `settle-${s.id}`} onClick={() => void verifyOrSettle(s.id, "verify")}>
                          Verify
                        </Button>
                      ) : null}
                      {s.status === "VERIFIED" ? (
                        <Button size="sm" loading={busy === `settle-${s.id}`} onClick={() => void verifyOrSettle(s.id, "settle")}>
                          Confirm settled
                        </Button>
                      ) : null}
                    </div>
                  ),
                },
              ]}
              empty={<EmptyState title="No settlements recorded" description="Recorded bank-to-platform settlement confirmations appear here." />}
            />
          </Card>

          <Card className="overflow-hidden">
            <CardHeader title="Platform Billing Invoices" />
            <DataTable
              rows={invoices}
              getRowKey={(i) => i.id}
              columns={[
                {
                  key: "num",
                  header: "Invoice",
                  render: (i) => (
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold">{i.invoiceNumber}</span>
                      <StatusBadge status={i.status} />
                    </div>
                  ),
                },
                {
                  key: "inst",
                  header: "Institution & Period",
                  render: (i) => (
                    <span className="text-xs text-slate-700">
                      {i.institutionName ?? "—"} · {i.periodMonth}
                    </span>
                  ),
                },
                {
                  key: "totals",
                  header: "Total / Paid / Outstanding",
                  render: (i) => (
                    <span className="font-mono text-xs">
                      {formatMoney(i.totalAmount, i.currency)} · Paid {formatMoney(i.amountPaid, i.currency)} · Due{" "}
                      {formatMoney(i.outstandingAmount, i.currency)}
                    </span>
                  ),
                },
              ]}
              empty={<EmptyState title="No invoices generated" description="Monthly platform fee invoices appear here." />}
            />
          </Card>
        </div>
      ) : null}

      {view === "reconciliation" && recon ? (
        <div className="space-y-6">
          <Card className="overflow-hidden">
            <CardHeader title="Expected vs Received vs Outstanding by Institution" />
            <DataTable
              rows={recon.byInstitution}
              getRowKey={(r) => r.institutionId}
              columns={[
                {
                  key: "inst",
                  header: "Institution",
                  render: (r) => (
                    <span className="text-xs font-semibold text-slate-800">
                      {r.institutionName} ({r.institutionCode})
                    </span>
                  ),
                },
                {
                  key: "expected",
                  header: "Expected",
                  render: (r) => <span className="font-mono text-xs">{formatMoney(r.expectedTotal)}</span>,
                },
                {
                  key: "received",
                  header: "Received",
                  render: (r) => <span className="font-mono text-xs text-emerald-700">{formatMoney(r.receivedTotal)}</span>,
                },
                {
                  key: "outstanding",
                  header: "Outstanding",
                  render: (r) => <span className="font-mono text-xs font-semibold text-amber-700">{formatMoney(r.outstandingTotal)}</span>,
                },
              ]}
              empty={<EmptyState title="No institution invoice balances" description="Reconciliation balances appear once invoices are generated." />}
            />
          </Card>

          <Card className="overflow-hidden">
            <CardHeader title="Unresolved Reconciliation Discrepancies" />
            <DataTable
              rows={recon.discrepancies}
              getRowKey={(d) => d.id}
              columns={[
                {
                  key: "inst",
                  header: "Institution / Guarantee",
                  render: (d) => (
                    <div className="text-xs">
                      <p className="font-semibold text-slate-800">{d.institution_name}</p>
                      <p className="font-mono text-[11px] text-slate-500">{d.guarantee_reference ?? "—"}</p>
                    </div>
                  ),
                },
                {
                  key: "type",
                  header: "Discrepancy",
                  render: (d) => <StatusBadge status={d.resolution_status} label={d.discrepancy_type} />,
                },
                {
                  key: "amounts",
                  header: "Expected vs Actual",
                  render: (d) => (
                    <span className="font-mono text-xs">
                      {formatMoney(Number(d.expected_amount))} vs {formatMoney(Number(d.actual_amount))}
                    </span>
                  ),
                },
              ]}
              empty={<EmptyState title="No unresolved discrepancies" description="All reconciled records currently match." />}
            />
          </Card>
        </div>
      ) : null}

      {view === "reports" ? (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-end gap-3 border-b border-slate-200 bg-slate-50/70 p-4">
            <Field label="Report Type">
              <Select value={reportType} onChange={(e) => setReportType(e.target.value)}>
                <option value="MONTHLY">Monthly Financial Report</option>
                <option value="DAILY">Daily Financial Report</option>
                <option value="BY_INSTITUTION">Institution-Wise Revenue</option>
                <option value="BY_PRODUCT">Guarantee-Product-Wise Fees</option>
                <option value="REFUNDS">Refunds & Reversals Report</option>
                <option value="SETTLEMENTS">Settlements Report</option>
                <option value="OUTSTANDING_RECEIVABLES">Outstanding Receivables</option>
                <option value="RECONCILIATION_DISCREPANCIES">Reconciliation Discrepancies</option>
              </Select>
            </Field>
            <Field label="From Date">
              <Input type="date" value={reportFrom} onChange={(e) => setReportFrom(e.target.value)} />
            </Field>
            <Field label="To Date">
              <Input type="date" value={reportTo} onChange={(e) => setReportTo(e.target.value)} />
            </Field>
            <Button variant="outline" onClick={downloadReportCsv} disabled={!reportData?.csv}>
              <Download className="size-4" />
              Export CSV ({reportData?.totalRows ?? 0} rows)
            </Button>
          </div>
          <CardContent className="p-0 overflow-x-auto">
            {reportData && reportData.rows.length > 0 ? (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                  <tr>
                    {Object.keys(reportData.rows[0]).map((col) => (
                      <th key={col} className="px-4 py-3">{col.replaceAll("_", " ")}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reportData.rows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50">
                      {Object.keys(reportData.rows[0]).map((col) => (
                        <td key={col} className="px-4 py-2.5 font-mono text-slate-700">
                          {String(row[col] ?? "—")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <EmptyState title="No report rows" description="No financial records matched the selected report type and date range." />
            )}
          </CardContent>
        </Card>
      ) : null}

      <DetailDrawer
        open={txOpen}
        onClose={() => setTxOpen(false)}
        title="Record Platform Fee Transaction"
        footer={
          <>
            <Button variant="outline" onClick={() => setTxOpen(false)}>Cancel</Button>
            <Button loading={busy === "tx"} onClick={() => void createFeeTransaction()}>Record transaction</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Institution" required>
            <Select
              value={txForm.institutionId || institutions[0]?.id || ""}
              onChange={(e) => setTxForm({ ...txForm, institutionId: e.target.value })}
            >
              {institutions.map((inst) => (
                <option key={inst.id} value={inst.id}>
                  {inst.legal_name} ({inst.code})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Fee Category" required>
            <Select value={txForm.feeType} onChange={(e) => setTxForm({ ...txForm, feeType: e.target.value })}>
              <option value="INSTITUTION_REGISTRATION_FEE">Institution Registration Fee</option>
              <option value="APPLICANT_REGISTRATION_FEE">Applicant Registration Fee</option>
              <option value="PLATFORM_SERVICE_FEE">Platform Service Fee</option>
              <option value="GUARANTEE_PROCESSING_FEE">Guarantee Processing Fee</option>
              <option value="PLATFORM_COMMISSION">Platform Commission</option>
              <option value="VERIFICATION_FEE">Verification Fee</option>
            </Select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Amount (ETB)" required>
              <Input value={txForm.amount} onChange={(e) => setTxForm({ ...txForm, amount: e.target.value })} placeholder="5000" />
            </Field>
            <Field label="Tax Amount (ETB)">
              <Input value={txForm.taxAmount} onChange={(e) => setTxForm({ ...txForm, taxAmount: e.target.value })} placeholder="750" />
            </Field>
          </div>
          <Field label="Payment Channel">
            <Input value={txForm.paymentChannel} onChange={(e) => setTxForm({ ...txForm, paymentChannel: e.target.value })} />
          </Field>
          <Field label="Payment Reference">
            <Input value={txForm.paymentReference} onChange={(e) => setTxForm({ ...txForm, paymentReference: e.target.value })} />
          </Field>
          <Field label="Note">
            <Textarea value={txForm.note} onChange={(e) => setTxForm({ ...txForm, note: e.target.value })} />
          </Field>
        </div>
      </DetailDrawer>

      <DetailDrawer
        open={tariffOpen}
        onClose={() => setTariffOpen(false)}
        title="Create Versioned Tariff Schedule"
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setTariffOpen(false)}>Cancel</Button>
            <Button loading={busy === "tariff"} onClick={() => void createTariff()}>Create tariff version</Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tariff Code" required>
            <Input value={tariffForm.code} onChange={(e) => setTariffForm({ ...tariffForm, code: e.target.value })} placeholder="e.g. SVC-STD" />
          </Field>
          <Field label="Tariff Name" required>
            <Input value={tariffForm.name} onChange={(e) => setTariffForm({ ...tariffForm, name: e.target.value })} placeholder="Standard Platform Service Fee" />
          </Field>
          <Field label="Fee Type">
            <Select value={tariffForm.feeType} onChange={(e) => setTariffForm({ ...tariffForm, feeType: e.target.value })}>
              <option value="INSTITUTION_REGISTRATION_FEE">Institution Registration Fee</option>
              <option value="APPLICANT_REGISTRATION_FEE">Applicant Registration Fee</option>
              <option value="PLATFORM_SERVICE_FEE">Platform Service Fee</option>
              <option value="GUARANTEE_PROCESSING_FEE">Guarantee Processing Fee</option>
              <option value="PLATFORM_COMMISSION">Platform Commission</option>
            </Select>
          </Field>
          <Field label="Calculation">
            <Select value={tariffForm.calculation} onChange={(e) => setTariffForm({ ...tariffForm, calculation: e.target.value })}>
              <option value="FLAT">FLAT</option>
              <option value="PERCENTAGE">PERCENTAGE</option>
              <option value="PERCENTAGE_WITH_MIN">PERCENTAGE_WITH_MIN</option>
              <option value="PERCENTAGE_WITH_MIN_MAX">PERCENTAGE_WITH_MIN_MAX</option>
            </Select>
          </Field>
          {tariffForm.calculation === "FLAT" ? (
            <Field label="Flat Amount (ETB)" required>
              <Input value={tariffForm.flatAmount} onChange={(e) => setTariffForm({ ...tariffForm, flatAmount: e.target.value })} />
            </Field>
          ) : (
            <Field label="Rate (%)" required>
              <Input value={tariffForm.ratePercent} onChange={(e) => setTariffForm({ ...tariffForm, ratePercent: e.target.value })} />
            </Field>
          )}
          <Field label="Tax Rate (%)">
            <Input value={tariffForm.taxRatePercent} onChange={(e) => setTariffForm({ ...tariffForm, taxRatePercent: e.target.value })} />
          </Field>
          <Field label="Product Scope (Optional)">
            <Select value={tariffForm.productCode} onChange={(e) => setTariffForm({ ...tariffForm, productCode: e.target.value })}>
              <option value="">All products</option>
              {products.map((p) => (
                <option key={p.code} value={p.code}>{p.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Effective From">
            <Input type="date" value={tariffForm.effectiveFrom} onChange={(e) => setTariffForm({ ...tariffForm, effectiveFrom: e.target.value })} />
          </Field>
          <Field label="Change Note" className="sm:col-span-2">
            <Textarea value={tariffForm.changeNote} onChange={(e) => setTariffForm({ ...tariffForm, changeNote: e.target.value })} />
          </Field>
        </div>
      </DetailDrawer>

      <DetailDrawer
        open={refundOpen}
        onClose={() => setRefundOpen(false)}
        title="Request Immutable Refund / Reversal"
        footer={
          <>
            <Button variant="outline" onClick={() => setRefundOpen(false)}>Cancel</Button>
            <Button loading={busy === "refund"} onClick={() => void createRefund()}>Submit request</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Original Fee Transaction" required>
            <Select value={refundForm.feeRecordId} onChange={(e) => setRefundForm({ ...refundForm, feeRecordId: e.target.value })}>
              <option value="">Select transaction...</option>
              {transactions.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.reference} · {t.institutionName} · {formatMoney(t.amount, t.currency)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Type">
            <Select value={refundForm.refundType} onChange={(e) => setRefundForm({ ...refundForm, refundType: e.target.value as "REFUND" | "REVERSAL" })}>
              <option value="REFUND">REFUND</option>
              <option value="REVERSAL">REVERSAL</option>
            </Select>
          </Field>
          <Field label="Amount (ETB)" required>
            <Input value={refundForm.amount} onChange={(e) => setRefundForm({ ...refundForm, amount: e.target.value })} />
          </Field>
          <Field label="Evidence Reference">
            <Input value={refundForm.evidenceRef} onChange={(e) => setRefundForm({ ...refundForm, evidenceRef: e.target.value })} placeholder="Ticket or memo reference" />
          </Field>
          <Field label="Reason" required>
            <Textarea value={refundForm.reason} onChange={(e) => setRefundForm({ ...refundForm, reason: e.target.value })} placeholder="Min 5 characters..." />
          </Field>
        </div>
      </DetailDrawer>
    </div>
  );
}
