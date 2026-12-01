"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Clock3,
  FileCheck2,
  MessageSquarePlus,
  Send,
  ShieldCheck,
  Upload,
  XCircle,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { StatusProgress } from "@/components/shared/status-progress";
import { PageHeader } from "@/components/shared/page-header";
import { DetailGrid } from "@/components/shared/detail-grid";
import { Timeline } from "@/components/shared/timeline";
import { DocumentCard } from "@/components/shared/document-card";
import { EmptyState } from "@/components/shared/states";
import { Modal } from "@/components/ui/modal";
import { Field, Textarea } from "@/components/ui/form-controls";
import { ApiClient } from "@/lib/api-client";
import { config } from "@/config/runtime";
import { currentAccessToken } from "@/services/auth.service";
import { useDemo } from "@/store/demo-store";
import { formatMoney } from "@/lib/utils";
import type { DocumentRecord, TimelineEvent } from "@/types";

interface DetailPayload {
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
  guarantee?: { id: string; reference: string } | null;
}

export function ApplicantApplicationDetail({
  applicationId,
}: {
  applicationId: string;
}) {
  const router = useRouter();
  const {
    applications,
    busyAction,
    addToast,
    withdrawApplication,
    respondToInfoRequest,
    uploadDocument,
    refreshWorkspaceData,
  } = useDemo();
  const application = applications.find(
    (a) => a.id === applicationId || a.reference === applicationId,
  );
  const [detail, setDetail] = useState<DetailPayload | null>(null);
  const [modalMode, setModalMode] = useState<"withdraw" | "respond" | null>(null);
  const [note, setNote] = useState("");
  const [submittingDraft, setSubmittingDraft] = useState(false);

  const loadDetail = useCallback(async () => {
    const client = new ApiClient({
      baseUrl: config.apiBaseUrl,
      getToken: currentAccessToken,
    });
    const res = await client
      .get<DetailPayload>(`/api/v1/applications/${encodeURIComponent(applicationId)}`)
      .catch(() => null);
    if (res) setDetail(res);
  }, [applicationId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  if (!application) {
    return (
      <Card>
        <EmptyState
          title="Application not found"
          description="The requested application was not found in your organization."
          action={
            <Button variant="outline" onClick={() => router.push("/applicant/applications")}>
              <ArrowLeft className="size-4" />
              Back to applications
            </Button>
          }
        />
      </Card>
    );
  }

  const mappedEvents: TimelineEvent[] = detail?.events?.length
    ? detail.events.map((evt) => ({
        id: evt.id,
        title: evt.event_type.replaceAll("_", " "),
        description: evt.summary,
        date: new Date(evt.created_at).toLocaleString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }),
        actor: `${evt.actor_name} (${evt.actor_role})`,
        tone: evt.to_status.includes("REJECT") ? "danger" : "success",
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

  const handleUploadExtra = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await uploadDocument(file, "APPLICATION", application.id, "Supporting Document");
      addToast("Document uploaded", `${file.name} attached and SHA-256 verified.`);
      await loadDetail();
    } catch (err) {
      addToast("Upload failed", err instanceof Error ? err.message : "Failed to upload.", "danger");
    } finally {
      e.target.value = "";
    }
  };

  const handleSubmitDraft = async () => {
    setSubmittingDraft(true);
    try {
      const client = new ApiClient({
        baseUrl: config.apiBaseUrl,
        getToken: currentAccessToken,
      });
      await client.post(`/api/v1/applications/${encodeURIComponent(application.id)}/submit`, {});
      addToast("Application submitted", `${application.reference} routed to ${application.bank}.`);
      await refreshWorkspaceData();
      await loadDetail();
    } catch (err) {
      addToast("Submit failed", err instanceof Error ? err.message : "Could not submit.", "danger");
    } finally {
      setSubmittingDraft(false);
    }
  };

  const canRespondInfo = ["RETURNED_TO_APPLICANT", "MORE_INFORMATION_REQUIRED"].includes(
    application.status,
  );
  const canWithdraw = [
    "DRAFT",
    "SUBMITTED",
    "PENDING_MAKER",
    "RETURNED_TO_APPLICANT",
    "MORE_INFORMATION_REQUIRED",
  ].includes(application.status);

  return (
    <>
      <Link
        href="/applicant/applications"
        className="mb-4 inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-slate-900"
      >
        <ArrowLeft className="size-3.5" />
        Back to applications
      </Link>
      <PageHeader
        eyebrow={application.type}
        title={application.reference}
        description={application.contractTitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={application.status} />
            <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
              <Clock3 className="size-3" />
              {application.sla}
            </span>
            {application.status === "DRAFT" ? (
              <Button size="sm" loading={submittingDraft} onClick={() => void handleSubmitDraft()}>
                <Send className="size-3.5" />
                Submit to issuer
              </Button>
            ) : null}
            {canRespondInfo ? (
              <Button size="sm" onClick={() => setModalMode("respond")}>
                <MessageSquarePlus className="size-3.5" />
                Respond to info request
              </Button>
            ) : null}
            {canWithdraw ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setModalMode("withdraw")}
              >
                <XCircle className="size-3.5" />
                Withdraw
              </Button>
            ) : null}
          </div>
        }
      />

      <StatusProgress status={application.status} className="mb-6" />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_330px]">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader title="Application details" />
            <CardContent>
              <DetailGrid
                columns={2}
                items={[
                  { label: "Applicant", value: application.applicant },
                  { label: "Beneficiary", value: application.beneficiary },
                  { label: "Issuing bank", value: application.bank },
                  { label: "Guarantee type", value: application.type },
                  { label: "Guarantee amount", value: formatMoney(application.amount) },
                  { label: "Tender / contract value", value: formatMoney(application.tenderValue) },
                  { label: "Contract / tender ref", value: application.contractReference },
                  { label: "Validity", value: `${application.effectiveDate} to ${application.expiryDate}` },
                  { label: "Submitted", value: application.submittedAt },
                  { label: "Issuer assignee", value: application.assignee },
                ]}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader
              title="Supporting documents"
              action={
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  <Upload className="size-3.5" />
                  Upload PDF / image
                  <input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg"
                    className="hidden"
                    onChange={(e) => void handleUploadExtra(e)}
                  />
                </label>
              }
            />
            <CardContent className="space-y-3">
              {mappedDocs.length > 0 ? (
                mappedDocs.map((doc) => (
                  <DocumentCard
                    key={doc.id}
                    document={doc}
                    onDownload={() => void handleDownload(doc.id, doc.name)}
                  />
                ))
              ) : (
                <p className="text-xs text-slate-500">
                  No documents uploaded yet. Upload supporting PDF or image documents above.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader title="Exchange & workflow timeline" />
            <CardContent>
              <Timeline events={mappedEvents} />
            </CardContent>
          </Card>
        </div>

        <div className="space-y-5">
          {detail?.guarantee ? (
            <Card className="border-emerald-200 bg-emerald-50/70">
              <CardContent className="space-y-3 p-5">
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                  Registered in National Registry
                </p>
                <p className="font-mono text-sm font-bold text-emerald-950">
                  {detail.guarantee.reference}
                </p>
                <Link
                  href={`/applicant/guarantees/${detail.guarantee.id}`}
                  className="inline-flex text-xs font-semibold text-[#093566] hover:underline"
                >
                  Open registered guarantee →
                </Link>
              </CardContent>
            </Card>
          ) : null}

          <Card className="border-[#07182C] bg-[#07182C] text-white">
            <CardContent className="space-y-3">
              <div className="flex items-center gap-2 text-[13px] font-semibold">
                <ShieldCheck className="size-4 text-[#8FB7DD]" />
                Priority · {application.priority}
              </div>
              <p className="text-xs leading-5 text-slate-300">
                Routed through Maker → Checker → Approver segregation of duties and authenticated Issuer Confirmation before Registry publication.
              </p>
              <div className="rounded-lg bg-white/8 p-3">
                <p className="text-[10px] uppercase tracking-wider text-slate-400">
                  Requested face value
                </p>
                <p className="mt-1 font-mono text-sm font-bold text-white">
                  {formatMoney(application.exposure)}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader title="Observations & notes" />
            <CardContent>
              <p className="text-xs font-semibold text-slate-800">
                Risk tier · {application.riskLevel ?? "Low"}
              </p>
              <ul className="mt-3 space-y-2">
                {application.riskObservations.map((observation) => (
                  <li
                    key={observation}
                    className="flex gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-5 text-slate-600"
                  >
                    <FileCheck2 className="mt-0.5 size-3.5 shrink-0 text-[#093566]" />
                    {observation}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>

      {modalMode ? (
        <Modal
          open
          onClose={() => {
            setModalMode(null);
            setNote("");
          }}
          title={
            modalMode === "withdraw"
              ? "Withdraw application"
              : "Respond to information request"
          }
          description={
            modalMode === "withdraw"
              ? "Record the reason for withdrawing this guarantee application."
              : "Provide the requested clarification or information to return the application to the issuer Maker."
          }
          footer={
            <>
              <Button variant="outline" onClick={() => setModalMode(null)}>
                Cancel
              </Button>
              <Button
                variant={modalMode === "withdraw" ? "danger" : "primary"}
                loading={busyAction === "transition-" + application.id}
                disabled={note.trim().length < 3}
                onClick={async () => {
                  if (modalMode === "withdraw") {
                    await withdrawApplication(application.id, note);
                  } else {
                    await respondToInfoRequest(application.id, note);
                  }
                  setModalMode(null);
                  setNote("");
                  await loadDetail();
                }}
              >
                Confirm
              </Button>
            </>
          }
        >
          <Field label={modalMode === "withdraw" ? "Withdrawal reason" : "Response details"} required>
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Enter details (minimum 3 characters)"
            />
          </Field>
        </Modal>
      ) : null}
    </>
  );
}
