"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  CircleDollarSign,
  ClipboardCheck,
  FileCheck2,
  MessageSquarePlus,
  RotateCcw,
  Send,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge, PriorityBadge } from "@/components/ui/status-badge";
import { StatusProgress } from "@/components/shared/status-progress";
import { Modal } from "@/components/ui/modal";
import { Field, Input, Textarea } from "@/components/ui/form-controls";
import { PageHeader } from "@/components/shared/page-header";
import { DetailGrid } from "@/components/shared/detail-grid";
import { DocumentCard } from "@/components/shared/document-card";
import { Timeline } from "@/components/shared/timeline";
import { ApiClient } from "@/lib/api-client";
import { config } from "@/config/runtime";
import { currentAccessToken } from "@/services/auth.service";
import { useDemo } from "@/store/demo-store";
import { formatMoney } from "@/lib/utils";
import type { DocumentRecord, TimelineEvent } from "@/types";

type ModalAction =
  | "maker-start"
  | "maker-info"
  | "maker-checker"
  | "checker-start"
  | "checker-return"
  | "checker-approver"
  | "approver-start"
  | "approver-approve"
  | "approver-return"
  | "approver-reject";

const MODAL_COPY: Record<
  ModalAction,
  { title: string; description: string; reasonRequired: boolean; danger?: boolean }
> = {
  "maker-start": {
    title: "Start Maker review",
    description: "Claim this application for Maker preparation and underwriting review.",
    reasonRequired: false,
  },
  "maker-info": {
    title: "Return to Applicant for information",
    description: "Record what clarification or supporting document is needed from the Applicant.",
    reasonRequired: true,
  },
  "maker-checker": {
    title: "Submit to Checker",
    description: "Complete Maker preparation and route to an independent Issuer Checker.",
    reasonRequired: false,
  },
  "checker-start": {
    title: "Start Checker review",
    description: "Begin independent Checker verification (Maker segregation of duties enforced).",
    reasonRequired: false,
  },
  "checker-return": {
    title: "Return to Maker",
    description: "Send this application back to Maker with correction instructions.",
    reasonRequired: true,
  },
  "checker-approver": {
    title: "Forward to Approver",
    description: "Confirm independent Checker verification and submit to an authorized Issuer Approver.",
    reasonRequired: false,
  },
  "approver-start": {
    title: "Start Approver decision review",
    description: "Begin final Issuer Approver underwriting decision within delegated authority.",
    reasonRequired: false,
  },
  "approver-approve": {
    title: "Record Issuer Approval",
    description: "Approve the guarantee application within your delegated authority and queue for authoritative Issuer Confirmation.",
    reasonRequired: false,
  },
  "approver-return": {
    title: "Return to Maker",
    description: "Return the application to Maker for revision prior to approval.",
    reasonRequired: true,
  },
  "approver-reject": {
    title: "Reject application",
    description: "Record the formal issuer rejection decision and reason.",
    reasonRequired: true,
    danger: true,
  },
};

interface AppDetailResponse {
  events?: Array<{
    id: string;
    event_type: string;
    summary: string;
    actor_name: string;
    actor_role: string;
    created_at: string;
    to_status: string;
  }>;
  documents?: Array<{
    id: string;
    category: string;
    original_filename: string;
    size_bytes: number;
    version_no: number;
    created_at: string;
  }>;
}

export function ApplicationReview({
  applicationId,
  mode,
}: {
  applicationId: string;
  mode: "maker" | "checker" | "approver";
}) {
  const {
    applications,
    busyAction,
    makerAction,
    checkerAction,
    approverAction,
    addToast,
  } = useDemo();
  const [activeAction, setActiveAction] = useState<ModalAction | null>(null);
  const [reason, setReason] = useState("");
  const [decisionRef, setDecisionRef] = useState("");
  const [completedMessage, setCompletedMessage] = useState<string | null>(null);
  const [detail, setDetail] = useState<AppDetailResponse | null>(null);
  const router = useRouter();
  const application = applications.find(
    (item) => item.id === applicationId || item.reference === applicationId,
  );

  const loadDetail = useCallback(async () => {
    const client = new ApiClient({
      baseUrl: config.apiBaseUrl,
      getToken: currentAccessToken,
    });
    const res = await client
      .get<AppDetailResponse>(`/api/v1/applications/${encodeURIComponent(applicationId)}`)
      .catch(() => null);
    if (res) setDetail(res);
  }, [applicationId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const checklist = useMemo(
    () =>
      application
        ? [
            { label: "Applicant KYC/KYB", value: application.kycStatus, icon: UserCheck },
            {
              label: "Supporting documents",
              value: `${detail?.documents?.length ?? application.documents.length} uploaded`,
              icon: FileCheck2,
            },
            { label: "Collateral / reserve", value: application.collateralStatus, icon: CircleDollarSign },
            { label: "Issuer decision", value: application.issuerDecisionStatus || "PENDING", icon: ClipboardCheck },
          ]
        : [],
    [application, detail],
  );

  if (!application) {
    return (
      <Card>
        <CardContent className="p-10 text-center">
          <AlertTriangle className="mx-auto size-8 text-amber-600" />
          <h2 className="mt-3 text-lg font-semibold">Application not found</h2>
          <Button variant="outline" className="mt-4" onClick={() => router.back()}>
            Go back
          </Button>
        </CardContent>
      </Card>
    );
  }

  const mappedEvents: TimelineEvent[] = detail?.events?.length
    ? detail.events.map((e) => ({
        id: e.id,
        title: e.event_type.replaceAll("_", " "),
        description: e.summary,
        date: new Date(e.created_at).toLocaleString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }),
        actor: `${e.actor_name} (${e.actor_role})`,
        tone: e.to_status.includes("REJECT") ? "danger" : "success",
      }))
    : application.timeline;

  const mappedDocs: DocumentRecord[] = detail?.documents?.length
    ? detail.documents.map((d) => ({
        id: d.id,
        name: d.original_filename,
        category: d.category,
        size: `${Math.max(1, Math.round(d.size_bytes / 1024))} KB`,
        date: new Date(d.created_at).toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        }),
        status: "Verified",
        version: `v${d.version_no}`,
      }))
    : application.documents;

  const handleDownload = async (docId: string, filename: string) => {
    const token = currentAccessToken();
    const res = await fetch(`${config.apiBaseUrl}/api/v1/documents/${encodeURIComponent(docId)}/download`, {
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (!res.ok) {
      addToast("Download failed", "Unable to download document.", "danger");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const execute = async () => {
    if (!activeAction) return;
    const payload = {
      reason: reason.trim() || undefined,
      notes: reason.trim() || undefined,
      issuerDecisionReference: decisionRef.trim() || undefined,
      expectedVersion: application.version,
    };
    let result = null;
    if (activeAction === "maker-start") result = await makerAction(application.id, "start-review", payload);
    else if (activeAction === "maker-info") result = await makerAction(application.id, "request-info", payload);
    else if (activeAction === "maker-checker") result = await makerAction(application.id, "submit-to-checker", payload);
    else if (activeAction === "checker-start") result = await checkerAction(application.id, "start-review", payload);
    else if (activeAction === "checker-return") result = await checkerAction(application.id, "return-to-maker", payload);
    else if (activeAction === "checker-approver") result = await checkerAction(application.id, "submit-to-approver", payload);
    else if (activeAction === "approver-start") result = await approverAction(application.id, "start-review", payload);
    else if (activeAction === "approver-approve") result = await approverAction(application.id, "approve", payload);
    else if (activeAction === "approver-return") result = await approverAction(application.id, "return", payload);
    else if (activeAction === "approver-reject") result = await approverAction(application.id, "reject", payload);

    setActiveAction(null);
    setReason("");
    setDecisionRef("");
    await loadDetail();

    if (result) {
      if (activeAction === "maker-checker") {
        setCompletedMessage("Maker review submitted to independent Checker queue.");
      } else if (activeAction === "checker-approver") {
        setCompletedMessage("Checker review completed and forwarded to Issuer Approver.");
      } else if (activeAction === "approver-approve") {
        setCompletedMessage("Issuer internal approval recorded. Ready for Authoritative Issuance Confirmation.");
      }
    }
  };

  const backHref =
    mode === "maker"
      ? "/bank/drafts"
      : mode === "checker"
        ? "/bank/pending-reviews"
        : "/bank/pending-approvals";

  return (
    <>
      <button
        type="button"
        onClick={() => router.push(backHref)}
        className="mb-4 inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-slate-900"
      >
        <ArrowLeft className="size-3.5" />
        Back to {mode} queue
      </button>
      <PageHeader
        eyebrow={
          mode === "maker"
            ? "Stage 1 · Maker review"
            : mode === "checker"
              ? "Stage 2 · Independent Checker review"
              : "Stage 3 · Issuer Approver decision"
        }
        title={application.reference}
        description={application.type + " · " + application.contractTitle}
        actions={
          <>
            <PriorityBadge priority={application.priority} />
            <StatusBadge status={application.status} />
          </>
        }
      />

      <StatusProgress status={application.status} className="mb-6" />

      {completedMessage ? (
        <Card className="mb-6 border-emerald-200 bg-emerald-50/60">
          <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="size-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-emerald-950">{completedMessage}</p>
              <p className="mt-1 text-xs text-emerald-700">
                Audit event and institutional notifications recorded in PostgreSQL.
              </p>
            </div>
            {mode === "approver" ? (
              <Button onClick={() => router.push(`/bank/applications/${application.id}/sign`)}>
                Proceed to issuance confirmation
                <ArrowRight className="size-4" />
              </Button>
            ) : (
              <Button onClick={() => router.push(backHref)}>
                Return to queue
                <ArrowRight className="size-4" />
              </Button>
            )}
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_350px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Applicant & request summary" />
            <CardContent>
              <DetailGrid
                columns={3}
                items={[
                  { label: "Applicant", value: application.applicant },
                  { label: "Beneficiary", value: application.beneficiary },
                  { label: "Guarantee type", value: application.type },
                  { label: "Requested amount", value: formatMoney(application.amount) },
                  { label: "Effective date", value: application.effectiveDate },
                  { label: "Expiry date", value: application.expiryDate },
                  { label: "Contract / tender ref", value: application.contractReference },
                  { label: "Tender value", value: formatMoney(application.tenderValue) },
                  { label: "Submitted", value: application.submittedAt },
                ]}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader title="Control checklist" />
            <CardContent className="grid gap-3 sm:grid-cols-2">
              {checklist.map((item) => (
                <div key={item.label} className="flex items-center gap-3 rounded-lg border border-slate-200 p-4">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-[#EEF4FA] text-[#093566]">
                    <item.icon className="size-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] text-slate-500">{item.label}</p>
                    <p className="mt-0.5 text-xs font-semibold text-slate-800">{item.value}</p>
                  </div>
                  <Check className="size-4 text-emerald-600" />
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader title="Supporting documents" />
            <CardContent className="space-y-3">
              {mappedDocs.length > 0 ? (
                mappedDocs.map((document) => (
                  <DocumentCard
                    key={document.id}
                    document={document}
                    onDownload={() => void handleDownload(document.id, document.name)}
                  />
                ))
              ) : (
                <p className="text-xs text-slate-500">No supporting files uploaded for this application.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader title="Immutable workflow timeline" />
            <CardContent>
              <Timeline events={mappedEvents} />
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Exposure & risk" />
            <CardContent className="space-y-4">
              <div className="rounded-lg bg-slate-50 p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Requested guarantee exposure
                </p>
                <p className="mt-1.5 text-xl font-semibold text-slate-950">
                  {formatMoney(application.exposure)}
                </p>
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-800">Risk assessment</p>
                  <StatusBadge status={application.riskLevel} label={application.riskLevel} />
                </div>
                <ul className="mt-3 space-y-2">
                  {application.riskObservations.map((observation) => (
                    <li key={observation} className="flex gap-2 text-xs leading-5 text-slate-600">
                      <Check className="mt-0.5 size-3.5 shrink-0 text-[#093566]" />
                      {observation}
                    </li>
                  ))}
                </ul>
              </div>
            </CardContent>
          </Card>

          <Card className="border-[#07182C]/20">
            <CardHeader
              title={
                mode === "maker"
                  ? "Maker actions"
                  : mode === "checker"
                    ? "Checker actions"
                    : "Approver decision"
              }
              description={
                mode === "maker"
                  ? "Prepare and submit to an independent Checker."
                  : mode === "checker"
                    ? "Verify Maker work; forward to Approver or return to Maker."
                    : "Record bank-authorized decision within your delegated authority."
              }
            />
            <CardContent className="space-y-2 p-4">
              {mode === "maker" ? (
                <>
                  {["SUBMITTED", "ROUTED_TO_ISSUER", "ISSUER_ACKNOWLEDGED", "PENDING_MAKER", "RETURNED_TO_MAKER"].includes(application.status) ? (
                    <Button className="w-full" onClick={() => setActiveAction("maker-start")}>
                      <Building2 className="size-4" />
                      Start Maker review
                    </Button>
                  ) : null}
                  <Button className="w-full" onClick={() => setActiveAction("maker-checker")}>
                    <Send className="size-4" />
                    Submit to Checker
                  </Button>
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => setActiveAction("maker-info")}
                  >
                    <MessageSquarePlus className="size-4" />
                    Request info from Applicant
                  </Button>
                </>
              ) : mode === "checker" ? (
                <>
                  {application.status === "PENDING_CHECKER" ? (
                    <Button variant="outline" className="w-full" onClick={() => setActiveAction("checker-start")}>
                      <ClipboardCheck className="size-4" />
                      Start Checker review
                    </Button>
                  ) : null}
                  <Button className="w-full" onClick={() => setActiveAction("checker-approver")}>
                    <ShieldCheck className="size-4" />
                    Submit to Approver
                  </Button>
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => setActiveAction("checker-return")}
                  >
                    <RotateCcw className="size-4" />
                    Return to Maker
                  </Button>
                </>
              ) : (
                <>
                  {application.status === "PENDING_APPROVER" ? (
                    <Button variant="outline" className="w-full" onClick={() => setActiveAction("approver-start")}>
                      <ClipboardCheck className="size-4" />
                      Start Approver review
                    </Button>
                  ) : null}
                  <Button className="w-full" onClick={() => setActiveAction("approver-approve")}>
                    <ShieldCheck className="size-4" />
                    Approve (Issuer decision)
                  </Button>
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => setActiveAction("approver-return")}
                  >
                    <RotateCcw className="size-4" />
                    Return to Maker
                  </Button>
                  <Button
                    variant="ghost"
                    className="w-full text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                    onClick={() => setActiveAction("approver-reject")}
                  >
                    <X className="size-4" />
                    Reject application
                  </Button>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {activeAction ? (
        <Modal
          open
          onClose={() => setActiveAction(null)}
          title={MODAL_COPY[activeAction].title}
          description={MODAL_COPY[activeAction].description}
          footer={
            <>
              <Button variant="outline" onClick={() => setActiveAction(null)}>
                Cancel
              </Button>
              <Button
                variant={MODAL_COPY[activeAction].danger ? "danger" : "primary"}
                loading={busyAction === "transition-" + application.id}
                disabled={MODAL_COPY[activeAction].reasonRequired && reason.trim().length < 3}
                onClick={() => void execute()}
              >
                Confirm action
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            {activeAction === "approver-approve" ? (
              <Field label="Issuer core decision reference (optional)">
                <Input
                  value={decisionRef}
                  onChange={(e) => setDecisionRef(e.target.value)}
                  placeholder="e.g. CBE-CR-2026-0091"
                />
              </Field>
            ) : null}
            <Field
              label={MODAL_COPY[activeAction].reasonRequired ? "Reason / instruction" : "Review note"}
              required={MODAL_COPY[activeAction].reasonRequired}
              hint="Recorded in the immutable application_event and audit_event ledgers."
            >
              <Textarea
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Record the decision rationale or next instruction"
              />
            </Field>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
