"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Banknote,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Wallet,
  XCircle,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form-controls";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState } from "@/components/shared/states";
import { useDemo } from "@/store/demo-store";
import { hasPermission } from "@/config/permissions";
import { guaranteeService } from "@/services/guarantee.service";
import {
  cashMarginService,
  type BankAdapterCatalog,
  type CashMarginAccount,
  type CashMarginLedger,
  type CashMarginTransaction,
} from "@/services/cash-margin.service";
import { formatMoney } from "@/lib/utils";
import type { Guarantee } from "@/types";

type Method = "TRANSFER_TO_CASH_MARGIN_ACCOUNT" | "BLOCK_IN_APPLICANT_ACCOUNT";

export function CashMarginPage() {
  const { role, addToast } = useDemo();
  const canInitiate = hasPermission(role, "cashmargin", "create");
  const canApprove = hasPermission(role, "cashmargin", "approve");

  const [catalog, setCatalog] = useState<BankAdapterCatalog | null>(null);
  const [accounts, setAccounts] = useState<CashMarginAccount[]>([]);
  const [ledger, setLedger] = useState<CashMarginLedger[]>([]);
  const [transactions, setTransactions] = useState<CashMarginTransaction[]>([]);
  const [guarantees, setGuarantees] = useState<Guarantee[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const [accountNumber, setAccountNumber] = useState("");
  const [accountHolder, setAccountHolder] = useState("");
  const [customerTin, setCustomerTin] = useState("");
  const [bankCode, setBankCode] = useState("");
  const [verification, setVerification] = useState<{
    accountId: string;
    accountNumberMasked: string;
    accountStatus: string;
    ownershipMatch: boolean;
    tinMatch: boolean;
    message: string;
    environment: string;
  } | null>(null);
  const [balance, setBalance] = useState<{
    ledgerBalance: number;
    availableBalance: number;
    existingHolds: number;
    currency: string;
    environment: string;
  } | null>(null);

  const [guaranteeId, setGuaranteeId] = useState("");
  const [sourceAccountId, setSourceAccountId] = useState("");
  const [method, setMethod] = useState<Method>("TRANSFER_TO_CASH_MARGIN_ACCOUNT");
  const [marginPercentage, setMarginPercentage] = useState("10");
  const [marginAmount, setMarginAmount] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [catalogRes, accountRes, ledgerRes, txnRes, guaranteeRes] = await Promise.all([
        cashMarginService.adapterCatalog(),
        cashMarginService.listAccounts(),
        cashMarginService.listLedger(),
        cashMarginService.listTransactions(),
        guaranteeService.list(),
      ]);
      setCatalog(catalogRes);
      setAccounts(accountRes.content);
      setLedger(ledgerRes.content);
      setTransactions(txnRes.content);
      setGuarantees(guaranteeRes);
      const firstVerified = accountRes.content.find(
        (a) => a.verificationStatus === "VERIFIED" && a.status === "ACTIVE",
      );
      if (firstVerified) setSourceAccountId((prev) => prev || firstVerified.id);
    } catch (cause) {
      addToast(
        "Could not load cash-margin data",
        cause instanceof Error ? cause.message : "Please retry.",
        "danger",
      );
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const verifiedAccounts = useMemo(
    () => accounts.filter((a) => a.verificationStatus === "VERIFIED" && a.status === "ACTIVE"),
    [accounts],
  );
  const pending = useMemo(
    () =>
      transactions.filter((t) =>
        ["PENDING_APPROVAL", "RELEASE_REQUESTED", "PROCESSING", "FAILED"].includes(t.status),
      ),
    [transactions],
  );

  async function handleVerify() {
    if (!accountNumber.trim()) return;
    setBusy("verify");
    try {
      const result = await cashMarginService.verifyAccount({
        accountNumber: accountNumber.trim(),
        accountHolderName: accountHolder.trim() || undefined,
        customerTin: customerTin.trim() || undefined,
        bankCode: bankCode.trim() || undefined,
      });
      setVerification({
        accountId: result.accountId,
        accountNumberMasked: result.accountNumberMasked,
        accountStatus: result.accountStatus,
        ownershipMatch: result.ownershipMatch,
        tinMatch: result.tinMatch,
        message: result.message,
        environment: result.adapter.environment,
      });
      setSourceAccountId(result.accountId);
      addToast(
        result.status === "VERIFIED" ? "Account verified" : "Verification failed",
        result.message,
        result.status === "VERIFIED" ? "success" : "danger",
      );
      await load();
    } catch (cause) {
      addToast(
        "Verification failed",
        cause instanceof Error ? cause.message : "The bank adapter rejected the request.",
        "danger",
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleBalance() {
    const accountId = verification?.accountId ?? sourceAccountId;
    if (!accountId) return;
    setBusy("balance");
    try {
      const result = await cashMarginService.balance({ accountId });
      setBalance(result);
      addToast("Balance retrieved", `${result.message} (${result.environment})`);
    } catch (cause) {
      addToast(
        "Balance inquiry failed",
        cause instanceof Error ? cause.message : "Please retry.",
        "danger",
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleInitiate() {
    if (!guaranteeId || !sourceAccountId) {
      addToast("Select a guarantee and a verified account", "Both are required.", "warning");
      return;
    }
    setBusy("initiate");
    try {
      const result = await cashMarginService.initiate({
        guaranteeId,
        sourceAccountId,
        method,
        marginPercentage: marginAmount ? undefined : Number(marginPercentage),
        marginAmount: marginAmount ? Number(marginAmount) : undefined,
      });
      addToast(
        "Cash-margin request submitted",
        `${result.transaction.reference} is awaiting checker/approver authorization.`,
      );
      await load();
    } catch (cause) {
      addToast(
        "Could not initiate cash margin",
        cause instanceof Error ? cause.message : "Please retry.",
        "danger",
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleDecision(
    transaction: CashMarginTransaction,
    decision: "APPROVE" | "REJECT",
  ) {
    setBusy(transaction.id);
    try {
      await cashMarginService.decide(
        transaction.id,
        decision,
        decision === "REJECT" ? "Rejected from the bank operations console." : "Authorized in bank operations console.",
      );
      addToast(
        decision === "APPROVE" ? "Transaction authorized" : "Transaction rejected",
        `${transaction.reference} updated.`,
        decision === "APPROVE" ? "success" : "warning",
      );
      await load();
    } catch (cause) {
      addToast(
        "Decision failed",
        cause instanceof Error ? cause.message : "Please retry.",
        "danger",
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleRelease(entry: CashMarginLedger) {
    setBusy(entry.id);
    try {
      const txn = await cashMarginService.requestRelease(entry.id, {
        reason: "Release requested after guarantee eligibility review.",
        beneficiaryReleaseConfirmed: true,
      });
      addToast(
        "Release requested",
        `${txn.reference} awaits checker/approver authorization.`,
      );
      await load();
    } catch (cause) {
      addToast(
        "Release blocked",
        cause instanceof Error ? cause.message : "Please retry.",
        "danger",
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleReconcile(transaction: CashMarginTransaction) {
    setBusy(transaction.id);
    try {
      await cashMarginService.reconcile(transaction.id);
      addToast("Transaction reconciled", `${transaction.reference} status refreshed from the bank adapter.`);
      await load();
    } catch (cause) {
      addToast(
        "Reconciliation failed",
        cause instanceof Error ? cause.message : "Please retry.",
        "danger",
      );
    } finally {
      setBusy(null);
    }
  }

  const environment = catalog?.adapters[0]?.environment ?? "SANDBOX";

  return (
    <div className="space-y-5">
      <PageHeader
        title="Cash margin"
        actions={
          <Button variant="outline" onClick={() => void load()} loading={loading}>
            <RefreshCw className="size-4" />
            Refresh
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#EAECF0] bg-white px-4 py-3">
        <StatusBadge status={environment} label={`${environment} adapter`} />
        <p className="text-xs leading-5 text-slate-500">
          {catalog?.adapters[0]?.notice ??
            "Core Banking remains the authoritative source of balances and financial execution."}
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Verify applicant account" description="Verify ownership, TIN and account status before any margin instruction." />
          <CardContent className="space-y-4">
            <Field label="Account number" required>
              <Input
                value={accountNumber}
                onChange={(event) => setAccountNumber(event.target.value)}
                placeholder="1000123456789"
                inputMode="numeric"
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Account holder">
                <Input
                  value={accountHolder}
                  onChange={(event) => setAccountHolder(event.target.value)}
                  placeholder="ABC Construction PLC"
                />
              </Field>
              <Field label="Customer TIN">
                <Input
                  value={customerTin}
                  onChange={(event) => setCustomerTin(event.target.value)}
                  placeholder="0030003003"
                />
              </Field>
            </div>
            <Field label="Bank code">
              <Input
                value={bankCode}
                onChange={(event) => setBankCode(event.target.value)}
                placeholder="DEMO-BANK"
              />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void handleVerify()} loading={busy === "verify"} disabled={!accountNumber.trim()}>
                <ShieldCheck className="size-4" />
                Verify account
              </Button>
              <Button
                variant="outline"
                onClick={() => void handleBalance()}
                loading={busy === "balance"}
                disabled={!verification && !sourceAccountId}
              >
                <Wallet className="size-4" />
                Check balance
              </Button>
            </div>

            {verification ? (
              <div className="rounded-lg border border-[#EAECF0] bg-[#F9FAFB] p-3 text-xs text-slate-600">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={verification.accountStatus} />
                  <span className="font-mono">{verification.accountNumberMasked}</span>
                  <span>Ownership: {verification.ownershipMatch ? "matched" : "mismatch"}</span>
                  <span>TIN: {verification.tinMatch ? "matched" : "mismatch"}</span>
                </div>
                <p className="mt-2">{verification.message}</p>
              </div>
            ) : null}

            {balance ? (
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#EAECF0] p-3 text-xs sm:grid-cols-4">
                <div>
                  <p className="text-slate-400">Ledger</p>
                  <p className="font-mono font-semibold">{formatMoney(balance.ledgerBalance, balance.currency)}</p>
                </div>
                <div>
                  <p className="text-slate-400">Available</p>
                  <p className="font-mono font-semibold">{formatMoney(balance.availableBalance, balance.currency)}</p>
                </div>
                <div>
                  <p className="text-slate-400">Holds</p>
                  <p className="font-mono font-semibold">{formatMoney(balance.existingHolds, balance.currency)}</p>
                </div>
                <div>
                  <p className="text-slate-400">Environment</p>
                  <p className="font-semibold">{balance.environment}</p>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader title="Initiate cash margin" description="Maker initiates; a different checker/approver must authorize before the adapter is called." />
          <CardContent className="space-y-4">
            <Field label="Guarantee" required>
              <Select
                value={guaranteeId}
                onChange={(event) => setGuaranteeId(event.target.value)}
                options={guarantees.map((g) => ({
                  value: g.id,
                  label: `${g.reference} · ${formatMoney(g.amount, g.currency)}`,
                }))}
                placeholder="Select guarantee"
              />
            </Field>
            <Field label="Source account" required>
              <Select
                value={sourceAccountId}
                onChange={(event) => setSourceAccountId(event.target.value)}
                options={verifiedAccounts.map((a) => ({
                  value: a.id,
                  label: `${a.accountNumberMasked} · ${a.currency} · ${a.status}`,
                }))}
                placeholder="Verify an account first"
              />
            </Field>
            <Field label="Method" required>
              <Select
                value={method}
                onChange={(event) => setMethod(event.target.value as Method)}
                options={[
                  { value: "TRANSFER_TO_CASH_MARGIN_ACCOUNT", label: "Transfer to cash margin account" },
                  { value: "BLOCK_IN_APPLICANT_ACCOUNT", label: "Block / hold in applicant account" },
                ]}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Margin percentage" hint="Used when no fixed amount is supplied.">
                <Input
                  value={marginPercentage}
                  onChange={(event) => setMarginPercentage(event.target.value)}
                  inputMode="decimal"
                  disabled={Boolean(marginAmount)}
                />
              </Field>
              <Field label="Fixed margin amount" hint="Overrides the percentage.">
                <Input
                  value={marginAmount}
                  onChange={(event) => setMarginAmount(event.target.value)}
                  inputMode="decimal"
                  placeholder="Optional"
                />
              </Field>
            </div>
            <Button
              onClick={() => void handleInitiate()}
              loading={busy === "initiate"}
              disabled={!canInitiate || !guaranteeId || !sourceAccountId}
            >
              <Banknote className="size-4" />
              Submit for approval
            </Button>
            {!canInitiate ? (
              <p className="text-xs text-slate-500">Your role can review but not initiate cash-margin requests.</p>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader title="Cash-margin ledger" description="NDGP tracking and reconciliation record; Core Banking remains authoritative." />
        <CardContent className="p-0">
          {ledger.length === 0 ? (
            <EmptyState title="No cash-margin records" description="Verify an account and initiate a margin request to create the first ledger entry." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-y border-[#EAECF0] bg-[#F9FAFB] text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Reference</th>
                    <th className="px-4 py-2.5">Guarantee</th>
                    <th className="px-4 py-2.5">Method</th>
                    <th className="px-4 py-2.5">Margin</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.map((entry) => (
                    <tr key={entry.id} className="border-b border-[#F2F4F7] last:border-0">
                      <td className="px-4 py-3 font-mono font-semibold text-slate-800">{entry.reference}</td>
                      <td className="px-4 py-3">{entry.guaranteeReference ?? "—"}</td>
                      <td className="px-4 py-3">{entry.method.replaceAll("_", " ").toLowerCase()}</td>
                      <td className="px-4 py-3 font-mono">{formatMoney(entry.marginAmount, entry.currency)}</td>
                      <td className="px-4 py-3"><StatusBadge status={entry.status} /></td>
                      <td className="px-4 py-3">
                        {canInitiate && ["TRANSFERRED", "BLOCKED"].includes(entry.status) ? (
                          <Button
                            size="sm"
                            variant="outline"
                            loading={busy === entry.id}
                            onClick={() => void handleRelease(entry)}
                          >
                            Request release
                          </Button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader title="Authorization queue" description="Maker–checker–approver separation is enforced by the API." />
        <CardContent className="p-0">
          {pending.length === 0 ? (
            <EmptyState title="Nothing awaiting authorization" description="New margin and release requests appear here for a different authorized officer." />
          ) : (
            <div className="divide-y divide-[#F2F4F7]">
              {pending.map((txn) => (
                <div key={txn.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-mono text-xs font-semibold text-slate-800">{txn.reference}</p>
                      <StatusBadge status={txn.status} />
                      <span className="text-[11px] text-slate-400">{txn.action}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {formatMoney(txn.amount, txn.currency)} · {txn.environment ?? "SANDBOX"}
                      {txn.lastError ? ` · ${txn.lastError}` : ""}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {canApprove && ["PENDING_APPROVAL", "RELEASE_REQUESTED"].includes(txn.status) ? (
                      <>
                        <Button
                          size="sm"
                          loading={busy === txn.id}
                          onClick={() => void handleDecision(txn, "APPROVE")}
                        >
                          <CheckCircle2 className="size-4" />
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          loading={busy === txn.id}
                          onClick={() => void handleDecision(txn, "REJECT")}
                        >
                          <XCircle className="size-4" />
                          Reject
                        </Button>
                      </>
                    ) : null}
                    {["PROCESSING", "FAILED"].includes(txn.status) ? (
                      <Button
                        size="sm"
                        variant="outline"
                        loading={busy === txn.id}
                        onClick={() => void handleReconcile(txn)}
                      >
                        <RefreshCw className="size-4" />
                        Reconcile
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader title="Transaction history" description="Adapter references and confirmed execution evidence." />
        <CardContent className="p-0">
          {transactions.length === 0 ? (
            <EmptyState title="No transactions yet" description="Authorization and bank-adapter results are recorded here." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-y border-[#EAECF0] bg-[#F9FAFB] text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Reference</th>
                    <th className="px-4 py-2.5">Action</th>
                    <th className="px-4 py-2.5">Amount</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Bank reference</th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map((txn) => (
                    <tr key={txn.id} className="border-b border-[#F2F4F7] last:border-0">
                      <td className="px-4 py-3 font-mono font-semibold text-slate-800">{txn.reference}</td>
                      <td className="px-4 py-3">{txn.action}</td>
                      <td className="px-4 py-3 font-mono">{formatMoney(txn.amount, txn.currency)}</td>
                      <td className="px-4 py-3"><StatusBadge status={txn.status} /></td>
                      <td className="px-4 py-3 font-mono text-slate-500">{txn.adapterReference ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
