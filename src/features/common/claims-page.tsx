"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleCheckBig,
  FileUp,
  Plus,
  ReceiptText,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button, buttonStyles } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { DetailDrawer } from "@/components/shared/detail-drawer";
import { EmptyState } from "@/components/shared/states";
import { Field, Input, Select, Textarea, Checkbox } from "@/components/ui/form-controls";
import { useDemo } from "@/store/demo-store";
import { formatMoney } from "@/lib/utils";
import type { PortalId } from "@/types";

export function ClaimsPage({ portal }: { portal: PortalId }) {
  const { claims, guarantees, currentUser, createClaim, uploadDocument, busyAction, addToast } = useDemo();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [declared, setDeclared] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [claimFile, setClaimFile] = useState<File | null>(null);

  const scopedGuarantees = guarantees.filter((g) =>
    portal === "applicant"
      ? g.applicant.toLowerCase() === currentUser.organization.toLowerCase()
      : portal === "beneficiary"
        ? g.beneficiary.toLowerCase() === currentUser.organization.toLowerCase()
        : true,
  );
  const availableGuarantees = (scopedGuarantees.length > 0 ? scopedGuarantees : guarantees).filter(
    (g) => g.dischargeStatus !== "DISCHARGED" && g.status !== "RELEASED",
  );
  const [guaranteeRef, setGuaranteeRef] = useState("");
  const [claimAmount, setClaimAmount] = useState("");
  const [claimReason, setClaimReason] = useState("");

  const scoped =
    portal === "applicant"
      ? claims.filter((item) => item.applicant.toLowerCase() === currentUser.organization.toLowerCase())
      : portal === "beneficiary"
        ? claims.filter((item) => item.beneficiary.toLowerCase() === currentUser.organization.toLowerCase())
        : claims;

  const effectiveScoped = scoped.length > 0 ? scoped : claims;
  const selectedGuarantee =
    availableGuarantees.find((g) => g.reference === guaranteeRef) ?? availableGuarantees[0];
  const parsedAmount = Number(claimAmount.replaceAll(",", "")) || 0;

  const submit = async () => {
    if (!selectedGuarantee || parsedAmount <= 0 || !claimReason.trim()) return;
    try {
      const created = await createClaim({
        guaranteeReference: selectedGuarantee.reference,
        applicant: selectedGuarantee.applicant,
        beneficiary: selectedGuarantee.beneficiary || currentUser.organization,
        bank: selectedGuarantee.bank,
        amount: parsedAmount,
        reason: claimReason.trim(),
        documentName: claimFile?.name,
      });
      if (claimFile) {
        await uploadDocument(claimFile, "CLAIM", created.id, "Claim Demand");
      }
      setSubmittedRef(created.reference);
    } catch (cause) {
      addToast(
        "Claim submission failed",
        cause instanceof Error ? cause.message : "Could not submit claim.",
        "danger",
      );
    }
  };

  return (
    <>
      <PageHeader
        title={portal === "bank" ? "Claims decision queue" : "Claims"}
        actions={
          portal === "beneficiary" && availableGuarantees.length > 0 ? (
            <Button
              onClick={() => {
                setOpen(true);
                setStep(0);
                setSubmittedRef(null);
                setDeclared(false);
                setClaimFile(null);
                const first = availableGuarantees[0];
                setGuaranteeRef(first?.reference ?? "");
                setClaimAmount(first ? String(Math.min(first.amount, 500_000)) : "");
                setClaimReason("");
              }}
            >
              <Plus className="size-4" />
              Submit claim
            </Button>
          ) : undefined
        }
      />
      <div className="grid gap-4">
        {effectiveScoped.length === 0 ? (
          <Card>
            <EmptyState
              title="No claims recorded"
              description="Submitted demand claims against guarantees will appear here."
            />
          </Card>
        ) : (
          effectiveScoped.map((claim) => (
          <Card key={claim.id}>
            <CardContent className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[#07182C]">
                <ReceiptText className="size-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-mono text-xs font-bold text-[#07182C]">
                    {claim.reference}
                  </p>
                  <StatusBadge status={claim.status} />
                </div>
                <p className="mt-1.5 text-sm font-semibold text-slate-900">
                  {claim.guaranteeReference} · {formatMoney(claim.amount)}
                </p>
                <p className="mt-1 text-xs text-slate-500">{claim.reason}</p>
              </div>
              <div className="grid grid-cols-2 gap-x-8 gap-y-1 text-xs lg:text-right">
                <span className="text-slate-400">Bank</span>
                <span className="font-medium text-slate-700">{claim.bank}</span>
                <span className="text-slate-400">Due</span>
                <span className="font-medium text-slate-700">{claim.dueDate}</span>
              </div>
              <Link
                href={`/${portal}/claims/${encodeURIComponent(claim.id)}`}
                className={buttonStyles("outline", "sm")}
              >
                Review
              </Link>
            </CardContent>
          </Card>
        ))
        )}
      </div>

      <DetailDrawer
        open={open}
        onClose={() => setOpen(false)}
        title={submittedRef ? "Claim submitted" : "Submit guarantee claim"}
        description={submittedRef ? undefined : "Step " + (step + 1) + " of 3"}
        size="lg"
        footer={
          submittedRef ? (
            <Button onClick={() => setOpen(false)}>Done</Button>
          ) : (
            <>
              <Button
                variant="outline"
                disabled={step === 0}
                onClick={() => setStep((current) => current - 1)}
              >
                <ArrowLeft className="size-4" />
                Previous
              </Button>
              {step < 2 ? (
                <Button
                  disabled={step === 0 && (!selectedGuarantee || parsedAmount <= 0 || !claimReason.trim())}
                  onClick={() => setStep((current) => current + 1)}
                >
                  Continue
                  <ArrowRight className="size-4" />
                </Button>
              ) : (
                <Button
                  disabled={!declared || parsedAmount <= 0 || !claimReason.trim()}
                  loading={busyAction === "create-claim"}
                  onClick={() => void submit()}
                >
                  Submit claim
                </Button>
              )}
            </>
          )
        }
      >
        {submittedRef ? (
          <div className="py-8 text-center">
            <CircleCheckBig className="mx-auto size-12 text-emerald-700" />
            <h3 className="mt-4 text-lg font-semibold text-slate-950">{submittedRef}</h3>
            <p className="mt-2 text-sm text-slate-500">
              Status: Submitted · Queued for issuing bank adjudication
            </p>
          </div>
        ) : step === 0 ? (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Guarantee" className="sm:col-span-2" required>
              <Select
                value={selectedGuarantee?.reference ?? guaranteeRef}
                onChange={(e) => setGuaranteeRef(e.target.value)}
              >
                {availableGuarantees.map((g) => (
                  <option key={g.reference} value={g.reference}>
                    {g.reference} · {g.type} ({formatMoney(g.amount)})
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Claim amount" required>
              <Input
                value={claimAmount}
                onChange={(e) => setClaimAmount(e.target.value)}
                placeholder="e.g. 500000"
              />
            </Field>
            <Field label="Currency">
              <Input value="ETB" disabled />
            </Field>
            <Field label="Claim reason" className="sm:col-span-2" required>
              <Textarea
                value={claimReason}
                onChange={(e) => setClaimReason(e.target.value)}
                placeholder="State the contractual basis and demand details..."
              />
            </Field>
          </div>
        ) : step === 1 ? (
          <div>
            <label className="flex w-full cursor-pointer flex-col items-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center transition hover:border-[#093566]">
              <FileUp className="size-6 text-[#093566]" />
              <span className="mt-3 text-sm font-semibold text-slate-800">
                Attach supporting claim evidence (optional)
              </span>
              <span className="mt-1 text-xs text-slate-500">
                Formal demand letter, notice of default, or supporting PDF/image
              </span>
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg"
                className="hidden"
                onChange={(e) => setClaimFile(e.target.files?.[0] ?? null)}
              />
            </label>
            {claimFile ? (
              <div className="mt-4 flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
                <Check className="size-4 text-emerald-700" />
                <span className="text-xs font-semibold text-emerald-800">
                  {claimFile.name} · {(Math.max(1, Math.round(claimFile.size / 1024)))} KB ready for SHA-256 upload
                </span>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="space-y-5">
            <div className="rounded-lg border border-slate-200 p-4">
              <p className="text-xs font-semibold text-slate-900">Claim summary</p>
              <div className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
                <p>
                  <span className="text-slate-400">Guarantee:</span>{" "}
                  <strong>{selectedGuarantee?.reference ?? guaranteeRef}</strong>
                </p>
                <p>
                  <span className="text-slate-400">Amount:</span>{" "}
                  <strong>{formatMoney(parsedAmount)}</strong>
                </p>
                <p>
                  <span className="text-slate-400">Bank:</span>{" "}
                  <strong>{selectedGuarantee?.bank ?? "Issuing Bank"}</strong>
                </p>
                <p>
                  <span className="text-slate-400">Evidence:</span>{" "}
                  <strong>{claimFile ? claimFile.name : "No file attached"}</strong>
                </p>
              </div>
            </div>
            <Checkbox
              checked={declared}
              onChange={setDeclared}
              label="I declare that this claim is authorized and accurate"
            />
          </div>
        )}
      </DetailDrawer>
    </>
  );
}
