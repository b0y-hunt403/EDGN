"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Banknote,
  Building2,
  FileCheck2,
  ReceiptText,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button, buttonStyles } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { PageHeader } from "@/components/shared/page-header";
import { DetailGrid } from "@/components/shared/detail-grid";
import { DetailDrawer } from "@/components/shared/detail-drawer";
import { DocumentCard } from "@/components/shared/document-card";
import { Timeline } from "@/components/shared/timeline";
import { Field, Input, Select, Textarea } from "@/components/ui/form-controls";
import { useDemo } from "@/store/demo-store";
import { formatMoney } from "@/lib/utils";
import type { ClaimStatus, TimelineEvent } from "@/types";

interface ClaimDecisionRow {
  id: string;
  decision: string;
  approved_amount: string | number | null;
  rejected_amount: string | number | null;
  reason: string;
  decision_reference: string;
  created_at: string;
}

interface ClaimSettlementRow {
  id: string;
  reference: string;
  payment_reference: string;
  payment_status: string;
  amount: string | number;
  currency: string;
  settlement_date: string;
  created_at: string;
}

interface LiveClaimDetail {
  approvedAmount?: number | null;
  rejectedAmount?: number | null;
  decisionNote?: string | null;
  decisions?: ClaimDecisionRow[];
  settlements?: ClaimSettlementRow[];
}

export function ClaimDetail({ claimId }: { claimId: string }) {
  const {
    claims,
    documents: allDocs,
    currentUser,
    fetchClaimDetail,
    updateClaimStatus,
    recordClaimSettlement,
    uploadDocument,
    downloadDocument,
    refreshWorkspaceData,
    busyAction,
    addToast,
  } = useDemo();

  const claim = claims.find((item) => item.id === claimId || item.reference === claimId);
  const [liveDetail, setLiveDetail] = useState<LiveClaimDetail | null>(null);

  const [decisionAction, setDecisionAction] = useState<{
    label: string;
    to: ClaimStatus;
  } | null>(null);
  const [decisionReason, setDecisionReason] = useState("");
  const [approvedAmountInput, setApprovedAmountInput] = useState("");

  const [settlementOpen, setSettlementOpen] = useState(false);
  const [paymentRef, setPaymentRef] = useState("");
  const [paymentStatus, setPaymentStatus] = useState<"PENDING" | "SETTLED">("SETTLED");
  const [settlementAmount, setSettlementAmount] = useState("");
  const [settlementDate, setSettlementDate] = useState(new Date().toISOString().slice(0, 10));

  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadCategory, setUploadCategory] = useState("Claim Evidence");
  const [uploading, setUploading] = useState(false);

  const loadDetail = useCallback(async (id: string) => {
    const res = await fetchClaimDetail(id);
    if (res) {
      setLiveDetail(res as unknown as LiveClaimDetail);
    }
  }, [fetchClaimDetail]);

  useEffect(() => {
    if (!claim) return;
    let active = true;
    void fetchClaimDetail(claim.id).then((res) => {
      if (active && res) {
        setLiveDetail(res as unknown as LiveClaimDetail);
      }
    });
    return () => {
      active = false;
    };
  }, [claim?.id, claim?.status, fetchClaimDetail]);

  const portalPrefix =
    currentUser.portal === "admin"
      ? "/admin"
      : currentUser.portal === "bank"
        ? "/bank"
        : currentUser.portal === "applicant"
          ? "/applicant"
          : "/beneficiary";
  const backHref = `${portalPrefix}/claims`;

  if (!claim) {
    return (
      <Card>
        <CardContent className="p-10 text-center">
          <ReceiptText className="mx-auto size-8 text-slate-400" />
          <h1 className="mt-4 text-lg font-semibold text-slate-950">Claim not found</h1>
          <p className="mt-2 text-sm text-slate-500">
            The claim record &quot;{claimId}&quot; was not found within your institutional scope.
          </p>
          <Link
            href={backHref}
            className="mt-6 inline-flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="size-4" />
            Back to claims
          </Link>
        </CardContent>
      </Card>
    );
  }

  const canDecide = currentUser.portal === "bank";
  const canApproveOrSettle = currentUser.roleId === "bank-approver";
  const canUploadDoc =
    currentUser.portal !== "admin" && currentUser.roleId !== "regulator";

  const nextActions: { label: string; to: ClaimStatus; needsApprover?: boolean; needsDrawer?: boolean }[] = [];
  if (canDecide) {
    const actions: Record<
      ClaimStatus,
      { label: string; to: ClaimStatus; needsApprover?: boolean; needsDrawer?: boolean }[]
    > = {
      SUBMITTED: [
        { label: "Start review", to: "UNDER_REVIEW" },
        { label: "Reject claim", to: "REJECTED", needsDrawer: true },
      ],
      UNDER_REVIEW: [
        { label: "Verify documents", to: "DOCUMENT_VERIFICATION" },
        { label: "Reject claim", to: "REJECTED", needsDrawer: true },
      ],
      DOCUMENT_VERIFICATION: [
        { label: "Approve claim", to: "APPROVED", needsApprover: true, needsDrawer: true },
        { label: "Partial approval", to: "PARTIALLY_APPROVED", needsApprover: true, needsDrawer: true },
        { label: "Reject claim", to: "REJECTED", needsDrawer: true },
      ],
      APPROVED: [{ label: "Queue payment", to: "PAYMENT_PENDING" }],
      PARTIALLY_APPROVED: [{ label: "Queue payment", to: "PAYMENT_PENDING" }],
      PAYMENT_PENDING: [{ label: "Mark settled", to: "SETTLED", needsApprover: true, needsDrawer: true }],
      SETTLED: [],
      REJECTED: [],
    };
    nextActions.push(
      ...(actions[claim.status] ?? []).filter((a) => !a.needsApprover || canApproveOrSettle),
    );
  }

  const canRecordSettlement =
    canApproveOrSettle &&
    ["APPROVED", "PARTIALLY_APPROVED", "PAYMENT_PENDING"].includes(claim.status);

  const claimDocuments = allDocs.filter(
    (doc) => doc.entityType === "CLAIM" && doc.entityId === claim.id,
  );
  const displayDocs =
    claimDocuments.length > 0
      ? claimDocuments.map((doc) => ({
          id: doc.id,
          name: doc.originalFilename,
          category: `${doc.category}${doc.uploadedByName ? ` · ${doc.uploadedByName}` : ""}`,
          size: `${Math.max(1, Math.round(doc.sizeBytes / 1024))} KB`,
          date: doc.createdAt ? doc.createdAt.slice(0, 10) : "—",
          status: (doc.sha256Hash ? "Verified" : "Pending") as "Verified" | "Pending",
        }))
      : claim.documents;

  const decisions = liveDetail?.decisions ?? [];
  const settlements = liveDetail?.settlements ?? [];
  const approvedAmount = liveDetail?.approvedAmount ?? null;
  const rejectedAmount = liveDetail?.rejectedAmount ?? null;
  const decisionNote = liveDetail?.decisionNote ?? null;

  const liveTimeline: TimelineEvent[] = [
    ...settlements.map((s) => ({
      id: `settle-${s.id}`,
      title: `Settlement ${s.payment_status}: ${s.reference}`,
      description: `Payment ref ${s.payment_reference} · ${s.currency} ${formatMoney(Number(s.amount))}`,
      date: s.settlement_date || s.created_at.slice(0, 10),
      actor: "Issuer Settlement Desk",
      tone: (s.payment_status === "SETTLED" ? "success" : "neutral") as TimelineEvent["tone"],
    })),
    ...decisions.map((d) => ({
      id: `dec-${d.id}`,
      title: `Decision ${d.decision.replaceAll("_", " ")} (${d.decision_reference})`,
      description: d.reason,
      date: d.created_at.slice(0, 10),
      actor: "Issuer Adjudication",
      tone: (d.decision === "REJECTED" ? "danger" : "success") as TimelineEvent["tone"],
    })),
    ...claim.timeline,
  ];
  if (liveTimeline.length === 0) {
    liveTimeline.push({
      id: `submitted-${claim.id}`,
      title: `Claim lodged (${claim.reference})`,
      description: claim.reason,
      date: claim.submittedDate,
      actor: claim.beneficiary || "Beneficiary",
      tone: "neutral",
    });
  }

  const workflowSteps = [
    {
      label: "Claim Submitted",
      activeStatuses: [
        "SUBMITTED",
        "UNDER_REVIEW",
        "DOCUMENT_VERIFICATION",
        "APPROVED",
        "PARTIALLY_APPROVED",
        "PAYMENT_PENDING",
        "SETTLED",
      ],
    },
    {
      label: "Initial Review",
      activeStatuses: [
        "UNDER_REVIEW",
        "DOCUMENT_VERIFICATION",
        "APPROVED",
        "PARTIALLY_APPROVED",
        "PAYMENT_PENDING",
        "SETTLED",
      ],
    },
    {
      label: "Document Verification",
      activeStatuses: [
        "DOCUMENT_VERIFICATION",
        "APPROVED",
        "PARTIALLY_APPROVED",
        "PAYMENT_PENDING",
        "SETTLED",
      ],
    },
    {
      label: "Approval / Rejection",
      activeStatuses: [
        "APPROVED",
        "PARTIALLY_APPROVED",
        "PAYMENT_PENDING",
        "SETTLED",
        "REJECTED",
      ],
    },
    { label: "Settlement", activeStatuses: ["PAYMENT_PENDING", "SETTLED"] },
  ];

  const handleActionClick = async (action: {
    label: string;
    to: ClaimStatus;
    needsDrawer?: boolean;
  }) => {
    if (action.needsDrawer) {
      setDecisionAction({ label: action.label, to: action.to });
      setDecisionReason(
        action.to === "REJECTED"
          ? ""
          : action.to === "PARTIALLY_APPROVED"
            ? "Partial claim amount approved based on verified demand evidence."
            : action.to === "SETTLED"
              ? "Claim payment settled and confirmed."
              : "Claim approved after document verification.",
      );
      setApprovedAmountInput(
        action.to === "PARTIALLY_APPROVED"
          ? String(Math.max(1, Math.floor(claim.amount / 2)))
          : String(claim.amount),
      );
      return;
    }
    await updateClaimStatus(claim.id, action.to);
    await loadDetail(claim.id);
  };

  const submitDecisionDrawer = async () => {
    if (!decisionAction) return;
    const numericApproved = Number(approvedAmountInput.replaceAll(",", ""));
    if (
      decisionAction.to === "PARTIALLY_APPROVED" &&
      (Number.isNaN(numericApproved) || numericApproved <= 0 || numericApproved >= claim.amount)
    ) {
      addToast(
        "Invalid partial amount",
        "Approved amount must be greater than 0 and less than the claimed amount.",
        "danger",
      );
      return;
    }
    await updateClaimStatus(
      claim.id,
      decisionAction.to,
      decisionReason.trim() || undefined,
      decisionAction.to === "PARTIALLY_APPROVED" ? numericApproved : undefined,
    );
    setDecisionAction(null);
    await loadDetail(claim.id);
  };

  const submitSettlement = async () => {
    const numericAmount = Number(settlementAmount.replaceAll(",", ""));
    if (!paymentRef.trim() || Number.isNaN(numericAmount) || numericAmount <= 0) return;
    await recordClaimSettlement(claim.id, {
      paymentReference: paymentRef.trim(),
      paymentStatus,
      amount: numericAmount,
      settlementDate,
    });
    setSettlementOpen(false);
    setPaymentRef("");
    await loadDetail(claim.id);
  };

  const handleUploadEvidence = async () => {
    if (!uploadFile) return;
    setUploading(true);
    try {
      await uploadDocument(uploadFile, "CLAIM", claim.id, uploadCategory);
      await refreshWorkspaceData();
      setUploadFile(null);
      addToast("Evidence uploaded", `${uploadFile.name} linked to ${claim.reference}.`);
    } catch (cause) {
      addToast(
        "Upload failed",
        cause instanceof Error ? cause.message : "Could not upload claim document.",
        "danger",
      );
    } finally {
      setUploading(false);
    }
  };

  const summaryItems = [
    { label: "Guarantee reference", value: claim.guaranteeReference },
    { label: "Status", value: <StatusBadge status={claim.status} /> },
    { label: "Claim amount", value: `${claim.currency} ${formatMoney(claim.amount)}` },
    ...(approvedAmount !== null
      ? [
          {
            label: "Approved amount",
            value: `${claim.currency} ${formatMoney(approvedAmount)}`,
          },
        ]
      : []),
    ...(rejectedAmount !== null && rejectedAmount > 0
      ? [
          {
            label: "Rejected amount",
            value: `${claim.currency} ${formatMoney(rejectedAmount)}`,
          },
        ]
      : []),
    {
      label: "Beneficiary",
      value: (
        <span className="flex items-center gap-2">
          <Building2 className="size-4 text-slate-400" />
          {claim.beneficiary}
        </span>
      ),
    },
    { label: "Applicant", value: claim.applicant },
    { label: "Issuing bank", value: claim.bank },
    { label: "Submitted", value: claim.submittedDate },
    { label: "Decision due", value: claim.dueDate },
    { label: "Assigned officer", value: claim.assignedOfficer },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Claim management"
        title={claim.reference}
        description="Beneficiary demand record linked to an active guarantee instrument."
        breadcrumbs={["Claims", claim.reference]}
        actions={
          <div className="flex items-center gap-2">
            <Link
              href={`${portalPrefix}/guarantees/${encodeURIComponent(claim.guaranteeReference)}`}
              className={buttonStyles("outline")}
            >
              <ShieldCheck className="size-4 text-[#093566]" />
              Associated guarantee
            </Link>
            <Link href={backHref} className={buttonStyles("outline")}>
              <ArrowLeft className="size-4" />
              Back to claims
            </Link>
          </div>
        }
      />

      <div className="mb-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <p className="mb-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">
          Claim Resolution Lifecycle
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {workflowSteps.map((step, idx) => {
            const isCompleted =
              step.activeStatuses.includes(claim.status) &&
              claim.status !== step.activeStatuses[0] &&
              !(idx === 3 && ["APPROVED", "PARTIALLY_APPROVED"].includes(claim.status)) &&
              claim.status !== "REJECTED";
            const isCurrent =
              claim.status === "REJECTED" && idx === 3
                ? true
                : claim.status === "SETTLED" && idx === 4
                  ? true
                  : idx === 3 && ["APPROVED", "PARTIALLY_APPROVED"].includes(claim.status)
                    ? true
                    : step.activeStatuses[0] === claim.status;

            return (
              <div
                key={step.label}
                className={`relative flex flex-col justify-center rounded-lg border p-3 text-center transition ${
                  claim.status === "REJECTED" && idx === 3
                    ? "border-rose-300 bg-rose-50 text-rose-800"
                    : isCurrent
                      ? "border-[#093566] bg-[#093566]/5 text-[#093566] font-semibold ring-1 ring-[#093566]"
                      : isCompleted
                        ? "border-emerald-200 bg-emerald-50/60 text-emerald-800 font-medium"
                        : "border-slate-200 bg-slate-50 text-slate-400"
                }`}
              >
                <span className="text-[10px] uppercase font-bold tracking-wider opacity-70">
                  Step {idx + 1}
                </span>
                <span className="mt-1 text-xs">{step.label}</span>
                {claim.status === "REJECTED" && idx === 3 ? (
                  <span className="mt-1 text-[10px] font-bold text-rose-700">Rejected</span>
                ) : isCurrent ? (
                  <span className="mt-1 text-[10px] font-bold text-[#093566]">
                    {claim.status === "PARTIALLY_APPROVED" && idx === 3
                      ? "Partially Approved"
                      : claim.status === "SETTLED" && idx === 4
                        ? "Settled"
                        : "In Progress"}
                  </span>
                ) : isCompleted ? (
                  <span className="mt-1 text-[10px] font-medium text-emerald-700">Completed</span>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          <Card>
            <CardHeader
              title="Claim summary"
              description="Recorded demand state and decision obligations."
            />
            <CardContent className="p-6">
              <DetailGrid columns={3} items={summaryItems} />
              <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50/60 p-4">
                <p className="text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400">
                  Claim reason
                </p>
                <p className="mt-1.5 text-sm leading-6 text-slate-700">{claim.reason}</p>
              </div>
              {decisionNote ? (
                <div className="mt-4 rounded-lg border border-slate-200 bg-white p-4">
                  <p className="text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400">
                    Latest decision note
                  </p>
                  <p className="mt-1.5 text-sm leading-6 text-slate-700">{decisionNote}</p>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader
              title="Claim documents"
              description="Beneficiary demand submissions and verification evidence."
            />
            <CardContent className="p-0">
              {displayDocs.length > 0 ? (
                <div className="divide-y divide-slate-100">
                  {displayDocs.map((doc) => (
                    <DocumentCard
                      key={doc.id}
                      document={doc}
                      onDownload={
                        claimDocuments.some((d) => d.id === doc.id)
                          ? () =>
                              void downloadDocument(doc.id, doc.name).catch((err) =>
                                addToast(
                                  "Download failed",
                                  err instanceof Error ? err.message : "Could not download file.",
                                  "danger",
                                ),
                              )
                          : undefined
                      }
                    />
                  ))}
                </div>
              ) : (
                <p className="px-6 py-6 text-xs text-slate-500">
                  No documents have been uploaded for this claim yet.
                </p>
              )}
              {canUploadDoc ? (
                <div className="border-t border-slate-100 bg-slate-50/70 p-4">
                  <p className="mb-2 text-xs font-semibold text-slate-700">
                    Attach supporting claim document
                  </p>
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <Select
                      value={uploadCategory}
                      onChange={(e) => setUploadCategory(e.target.value)}
                      className="sm:w-44"
                    >
                      <option value="Claim Demand">Claim Demand</option>
                      <option value="Claim Evidence">Claim Evidence</option>
                      <option value="Verification Report">Verification Report</option>
                      <option value="Settlement Advice">Settlement Advice</option>
                    </Select>
                    <Input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.docx,.txt"
                      onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                    />
                    <Button
                      size="sm"
                      disabled={!uploadFile}
                      loading={uploading}
                      onClick={() => void handleUploadEvidence()}
                    >
                      <Upload className="size-4" />
                      Upload
                    </Button>
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {decisions.length > 0 || settlements.length > 0 ? (
            <Card>
              <CardHeader
                title="Adjudication & settlement register"
                description="Official issuer claim decisions and payment settlement records."
              />
              <CardContent className="space-y-4 p-6">
                {decisions.map((d) => (
                  <div
                    key={d.id}
                    className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[#07182C]">
                        {d.decision_reference}
                      </span>
                      <StatusBadge status={d.decision} />
                    </div>
                    <p className="mt-1.5 text-slate-700">{d.reason}</p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Approved: {claim.currency} {formatMoney(Number(d.approved_amount ?? 0))} ·
                      Rejected: {claim.currency} {formatMoney(Number(d.rejected_amount ?? 0))} ·{" "}
                      {d.created_at.slice(0, 10)}
                    </p>
                  </div>
                ))}
                {settlements.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-emerald-950">{s.reference}</span>
                      <StatusBadge status={s.payment_status} />
                    </div>
                    <p className="mt-1 text-slate-700">
                      Payment ref: <span className="font-mono font-semibold">{s.payment_reference}</span> ·{" "}
                      {s.currency} {formatMoney(Number(s.amount))}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Settlement date: {String(s.settlement_date).slice(0, 10)}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="space-y-6">
          {canDecide && (nextActions.length > 0 || canRecordSettlement) ? (
            <Card>
              <CardHeader
                title="Decision actions"
                description="Adjudicate this claim through the issuer workflow."
              />
              <CardContent className="space-y-2.5 p-6">
                {nextActions.map((action) => (
                  <Button
                    key={action.to}
                    className="w-full"
                    variant={action.to === "REJECTED" ? "danger" : "primary"}
                    disabled={busyAction !== null}
                    loading={busyAction === "claim-" + claim.id}
                    onClick={() => void handleActionClick(action)}
                  >
                    {action.to === "REJECTED" ? (
                      <>
                        <ShieldCheck className="size-4" />
                        {action.label}
                      </>
                    ) : (
                      <>
                        <FileCheck2 className="size-4" />
                        {action.label}
                      </>
                    )}
                  </Button>
                ))}
                {canRecordSettlement ? (
                  <Button
                    variant="outline"
                    className="w-full"
                    disabled={busyAction !== null}
                    onClick={() => {
                      setSettlementAmount(String(approvedAmount ?? claim.amount));
                      setPaymentStatus("SETTLED");
                      setSettlementOpen(true);
                    }}
                  >
                    <Banknote className="size-4" />
                    Record payment settlement
                  </Button>
                ) : null}
                <p className="pt-1 text-[11px] leading-5 text-slate-400">
                  Transitions are persisted in PostgreSQL with full audit logging and SoD enforcement.
                </p>
              </CardContent>
            </Card>
          ) : canDecide ? (
            <Card>
              <CardContent className="p-6 text-center text-xs text-slate-500">
                {["SETTLED", "REJECTED"].includes(claim.status)
                  ? "This claim is final (settled or rejected) and cannot be transitioned further."
                  : "Awaiting Issuer Approver / Signatory authorization for the next claim decision."}
              </CardContent>
            </Card>
          ) : null}
          <Card>
            <CardHeader title="Activity timeline" description="Claim lifecycle events." />
            <CardContent className="p-6">
              <Timeline events={liveTimeline} compact />
            </CardContent>
          </Card>
        </div>
      </div>

      <DetailDrawer
        open={decisionAction !== null}
        onClose={() => setDecisionAction(null)}
        title={decisionAction ? `${decisionAction.label} · ${claim.reference}` : ""}
        footer={
          <>
            <Button variant="outline" onClick={() => setDecisionAction(null)}>
              Cancel
            </Button>
            <Button
              variant={decisionAction?.to === "REJECTED" ? "danger" : "primary"}
              disabled={
                (decisionAction?.to === "REJECTED" ||
                  decisionAction?.to === "PARTIALLY_APPROVED") &&
                decisionReason.trim().length < 3
              }
              loading={busyAction === "claim-" + claim.id}
              onClick={() => void submitDecisionDrawer()}
            >
              Confirm {decisionAction?.label.toLowerCase()}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {decisionAction?.to === "PARTIALLY_APPROVED" ? (
            <Field label={`Approved amount (${claim.currency})`} required>
              <Input
                type="number"
                min={1}
                max={claim.amount - 1}
                value={approvedAmountInput}
                onChange={(e) => setApprovedAmountInput(e.target.value)}
              />
            </Field>
          ) : null}
          <Field
            label="Decision rationale"
            required={
              decisionAction?.to === "REJECTED" ||
              decisionAction?.to === "PARTIALLY_APPROVED"
            }
          >
            <Textarea
              value={decisionReason}
              onChange={(e) => setDecisionReason(e.target.value)}
              placeholder="Provide formal adjudication rationale..."
            />
          </Field>
        </div>
      </DetailDrawer>

      <DetailDrawer
        open={settlementOpen}
        onClose={() => setSettlementOpen(false)}
        title={`Record settlement · ${claim.reference}`}
        footer={
          <>
            <Button variant="outline" onClick={() => setSettlementOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={
                paymentRef.trim().length < 3 ||
                Number(settlementAmount.replaceAll(",", "")) <= 0
              }
              loading={busyAction === "claim-settle-" + claim.id}
              onClick={() => void submitSettlement()}
            >
              Save settlement
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Payment reference" required>
            <Input
              value={paymentRef}
              onChange={(e) => setPaymentRef(e.target.value)}
              placeholder="e.g. RTGS-2026-88412"
            />
          </Field>
          <Field label="Payment status" required>
            <Select
              value={paymentStatus}
              onChange={(e) => setPaymentStatus(e.target.value as "PENDING" | "SETTLED")}
            >
              <option value="SETTLED">Settled</option>
              <option value="PENDING">Pending</option>
            </Select>
          </Field>
          <Field label={`Settlement amount (${claim.currency})`} required>
            <Input
              type="number"
              min={1}
              max={approvedAmount ?? claim.amount}
              value={settlementAmount}
              onChange={(e) => setSettlementAmount(e.target.value)}
            />
          </Field>
          <Field label="Settlement date">
            <Input
              type="date"
              value={settlementDate}
              onChange={(e) => setSettlementDate(e.target.value)}
            />
          </Field>
        </div>
      </DetailDrawer>
    </>
  );
}
