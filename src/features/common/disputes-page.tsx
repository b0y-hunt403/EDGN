"use client";

import { useCallback, useEffect, useState } from "react";
import {
  FileKey2,
  Gavel,
  MessageSquareWarning,
  Plus,
  Scale,
  Send,
  ShieldAlert,
  Upload,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { DetailDrawer } from "@/components/shared/detail-drawer";
import { DocumentCard } from "@/components/shared/document-card";
import { EmptyState } from "@/components/shared/states";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form-controls";
import { Tabs } from "@/components/ui/tabs";
import { useDemo } from "@/store/demo-store";
import {
  disputeWorkflowService,
  legalHoldService,
  type LegalHold,
} from "@/services/legal.service";
import { hasPermission } from "@/config/permissions";
import type { Dispute, PortalId } from "@/types";

interface DisputeMessageRow {
  id: string;
  message: string;
  confidentiality: string;
  sender_name?: string | null;
  sender_email?: string | null;
  created_at: string;
}

interface DisputeEvidenceRow {
  id: string;
  document_id?: string | null;
  category: string;
  title: string;
  description?: string | null;
  integrity_hash: string;
  submitted_by_name?: string | null;
  created_at: string;
}

interface DisputeDecisionRow {
  id: string;
  decision: string;
  reason: string;
  outcome?: string | null;
  is_appeal: boolean;
  is_final: boolean;
  decided_by_name?: string | null;
  created_at: string;
}

interface DisputePartyRow {
  id: string;
  partyRole: string;
  institutionName?: string | null;
  userName?: string | null;
  displayName: string;
}

interface DisputeStatusHistoryRow {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  actorName?: string | null;
  reason?: string | null;
  createdAt: string;
}

interface LiveDisputeDetail {
  id?: string;
  guaranteeId?: string;
  status?: string;
  resolutionSummary?: string | null;
  responseDeadline?: string | null;
  responseSubmittedAt?: string | null;
  escalatedAt?: string | null;
  escalationReason?: string | null;
  judicialCaseId?: string | null;
  judicialCaseReference?: string | null;
  legalHoldId?: string | null;
  legalHoldReference?: string | null;
  closureReason?: string | null;
  assignedToName?: string | null;
  issuerInstitutionId?: string | null;
  messages?: DisputeMessageRow[];
  evidence?: DisputeEvidenceRow[];
  decisions?: DisputeDecisionRow[];
  parties?: DisputePartyRow[];
  statusHistory?: DisputeStatusHistoryRow[];
}

export function DisputesPage({ portal }: { portal: PortalId }) {
  const [open, setOpen] = useState(false);
  const [activeDispute, setActiveDispute] = useState<Dispute | null>(null);
  const [detail, setDetail] = useState<LiveDisputeDetail | null>(null);
  const [roomTab, setRoomTab] = useState("messages");
  const [message, setMessage] = useState("");

  const [evidenceTitle, setEvidenceTitle] = useState("");
  const [evidenceCategory, setEvidenceCategory] = useState("Documentary Evidence");
  const [evidenceDesc, setEvidenceDesc] = useState("");
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);

  const [decisionLabel, setDecisionLabel] = useState("Upheld / Resolution Issued");
  const [decisionOutcome, setDecisionOutcome] = useState("");
  const [decisionReason, setDecisionReason] = useState("");
  const [isFinal, setIsFinal] = useState(false);
  const [isAppeal, setIsAppeal] = useState(false);

  const [workflowBusy, setWorkflowBusy] = useState<string | null>(null);
  const [transitionTarget, setTransitionTarget] = useState("UNDER_REVIEW");
  const [transitionNote, setTransitionNote] = useState("");
  const [responseText, setResponseText] = useState("");
  const [responseDeadline, setResponseDeadline] = useState("");
  const [escalationReason, setEscalationReason] = useState("");
  const [internalNote, setInternalNote] = useState("");
  const [assigneeEmail, setAssigneeEmail] = useState("");
  const [referralCourt, setReferralCourt] = useState("");
  const [referralCaseNumber, setReferralCaseNumber] = useState("");
  const [referralNotes, setReferralNotes] = useState("");
  const [holdReason, setHoldReason] = useState("");
  const [holdAuthority, setHoldAuthority] = useState("");
  const [holdEffectiveDate, setHoldEffectiveDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [linkedHold, setLinkedHold] = useState<LegalHold | null>(null);

  const {
    disputes,
    guarantees,
    documents: allDocs,
    currentUser,
    createDispute,
    fetchDisputeDetail,
    addDisputeMessage,
    addDisputeEvidence,
    decideDispute,
    uploadDocument,
    downloadDocument,
    refreshWorkspaceData,
    busyAction,
    addToast,
  } = useDemo();

  const [guaranteeId, setGuaranteeId] = useState(guarantees[0]?.id ?? "");
  const [disputeType, setDisputeType] = useState("Claim dispute");
  const [subject, setSubject] = useState("Disputed contractual demand");
  const [description, setDescription] = useState(
    "Provide the facts, requested outcome, and related communication references.",
  );

  const loadDisputeDetail = useCallback(
    async (id: string) => {
      const res = await fetchDisputeDetail(id);
      if (res) {
        setDetail(res as unknown as LiveDisputeDetail);
      }
    },
    [fetchDisputeDetail],
  );

  useEffect(() => {
    if (!activeDispute) {
      setDetail(null);
      return;
    }
    let active = true;
    void fetchDisputeDetail(activeDispute.id).then((res) => {
      if (active && res) {
        setDetail(res as unknown as LiveDisputeDetail);
      }
    });
    return () => {
      active = false;
    };
  }, [activeDispute?.id, fetchDisputeDetail]);

  const currentDispute = activeDispute
    ? (disputes.find((d) => d.id === activeDispute.id) ?? activeDispute)
    : null;
  const currentStatus = detail?.status ?? currentDispute?.status ?? "OPEN";
  const isClosed = currentStatus === "CLOSED";
  const isRegulator = currentUser.roleId === "regulator";
  const canOpenDispute =
    !isRegulator &&
    (portal === "applicant" || portal === "beneficiary" || portal === "bank") &&
    guarantees.length > 0;
  const canDecideDispute =
    currentUser.roleId === "super-admin" ||
    currentUser.roleId === "bank-approver" ||
    currentUser.roleId === "bank-admin";
  const canManageDispute =
    canDecideDispute || currentUser.roleId === "bank-checker" || currentUser.roleId === "bank-maker";
  const canCreateHold = hasPermission(currentUser.roleId, "legalhold", "create");
  const canReferToCourt =
    canDecideDispute && hasPermission(currentUser.roleId, "judicial", "create");

  const submit = async () => {
    const targetId = guaranteeId || guarantees[0]?.id;
    if (!targetId || !subject.trim()) return;
    const created = await createDispute({
      guaranteeId: targetId,
      disputeType,
      subject: subject.trim(),
      description: description.trim(),
    });
    if (created) {
      setOpen(false);
    }
  };

  const handlePostMessage = async () => {
    if (!currentDispute || !message.trim()) return;
    await addDisputeMessage(currentDispute.id, message.trim());
    setMessage("");
    await loadDisputeDetail(currentDispute.id);
  };

  const handleAddEvidence = async () => {
    if (!currentDispute || evidenceTitle.trim().length < 2) return;
    let documentId: string | undefined;
    try {
      if (evidenceFile) {
        const uploaded = await uploadDocument(
          evidenceFile,
          "DISPUTE",
          currentDispute.id,
          evidenceCategory,
        );
        documentId = uploaded.id;
      }
      await addDisputeEvidence(currentDispute.id, {
        category: evidenceCategory,
        title: evidenceTitle.trim(),
        description: evidenceDesc.trim() || undefined,
        documentId,
      });
      if (evidenceFile) {
        await refreshWorkspaceData();
      }
      setEvidenceTitle("");
      setEvidenceDesc("");
      setEvidenceFile(null);
      await loadDisputeDetail(currentDispute.id);
    } catch (cause) {
      addToast(
        "Evidence upload failed",
        cause instanceof Error ? cause.message : "Could not attach dispute evidence.",
        "danger",
      );
    }
  };

  const handleDecide = async () => {
    if (!currentDispute || decisionLabel.trim().length < 2 || decisionReason.trim().length < 5) {
      return;
    }
    await decideDispute(currentDispute.id, {
      decision: decisionLabel.trim(),
      reason: decisionReason.trim(),
      outcome: decisionOutcome.trim() || undefined,
      isFinal,
      isAppeal,
    });
    setDecisionReason("");
    setDecisionOutcome("");
    setIsFinal(false);
    setIsAppeal(false);
    await loadDisputeDetail(currentDispute.id);
  };

  async function runWorkflow(
    key: string,
    action: () => Promise<unknown>,
    successTitle: string,
  ) {
    if (!currentDispute) return;
    setWorkflowBusy(key);
    try {
      await action();
      addToast(successTitle, "Workflow state and audit history updated.", "success");
      await refreshWorkspaceData();
      await loadDisputeDetail(currentDispute.id);
    } catch (cause) {
      addToast(
        "Workflow action failed",
        cause instanceof Error ? cause.message : "Please retry.",
        "danger",
      );
    } finally {
      setWorkflowBusy(null);
    }
  }

  async function handleTransition() {
    if (!currentDispute) return;
    await runWorkflow(
      "transition",
      () =>
        disputeWorkflowService.transition(currentDispute.id, {
          status: transitionTarget,
          note: transitionNote.trim() || undefined,
          responseDeadline: responseDeadline || undefined,
        }),
      `Dispute moved to ${transitionTarget.toLowerCase().replaceAll("_", " ")}`,
    );
    setTransitionNote("");
  }

  async function handleResponse() {
    if (!currentDispute || responseText.trim().length < 3) return;
    await runWorkflow(
      "response",
      () =>
        disputeWorkflowService.respond(currentDispute.id, {
          response: responseText.trim(),
          responseDeadline: responseDeadline || undefined,
        }),
      "Response submitted",
    );
    setResponseText("");
  }

  async function handleEscalation() {
    if (!currentDispute || escalationReason.trim().length < 10) return;
    await runWorkflow(
      "escalate",
      () =>
        disputeWorkflowService.escalate(currentDispute.id, {
          reason: escalationReason.trim(),
          responseDeadline: responseDeadline || undefined,
        }),
      "Dispute escalated",
    );
    setEscalationReason("");
  }

  async function handleInternalNote() {
    if (!currentDispute || !internalNote.trim()) return;
    await runWorkflow(
      "internal-note",
      () => disputeWorkflowService.internalNote(currentDispute.id, internalNote.trim()),
      "Restricted internal note recorded",
    );
    setInternalNote("");
  }

  async function handleAssign() {
    if (!currentDispute || !assigneeEmail.trim()) return;
    await runWorkflow(
      "assign",
      () =>
        disputeWorkflowService.assign(currentDispute.id, {
          assignedToEmail: assigneeEmail.trim(),
        }),
      "Dispute officer assigned",
    );
    setAssigneeEmail("");
  }

  async function handleClose() {
    if (!currentDispute || transitionNote.trim().length < 5) return;
    await runWorkflow(
      "close",
      () => disputeWorkflowService.close(currentDispute.id, transitionNote.trim()),
      "Dispute closed",
    );
    setTransitionNote("");
  }

  async function handleReferral() {
    if (!currentDispute || !referralCourt.trim()) return;
    await runWorkflow(
      "referral",
      () =>
        disputeWorkflowService.referToCourt(currentDispute.id, {
          courtName: referralCourt.trim(),
          courtCaseNumber: referralCaseNumber.trim() || undefined,
          notes: referralNotes.trim() || undefined,
        }),
      "Dispute referred to court",
    );
    setReferralCourt("");
    setReferralCaseNumber("");
    setReferralNotes("");
  }

  async function handleCreateHold() {
    if (!currentDispute || !detail?.guaranteeId) return;
    if (holdReason.trim().length < 10 || holdAuthority.trim().length < 2) return;
    await runWorkflow(
      "create-hold",
      async () => {
        const hold = await legalHoldService.create({
          guaranteeId: detail.guaranteeId!,
          disputeId: currentDispute.id,
          reason: holdReason.trim(),
          requestingAuthority: holdAuthority.trim(),
          effectiveDate: holdEffectiveDate,
          submit: true,
        });
        setLinkedHold(hold);
        return hold;
      },
      "Legal hold submitted for approval",
    );
    setHoldReason("");
    setHoldAuthority("");
  }

  const disputeDocs = currentDispute
    ? allDocs.filter((d) => d.entityType === "DISPUTE" && d.entityId === currentDispute.id)
    : [];

  return (
    <>
      <PageHeader
        title="Disputes"
        actions={
          canOpenDispute ? (
            <Button onClick={() => setOpen(true)}>
              <Plus className="size-4" />
              Open dispute
            </Button>
          ) : undefined
        }
      />
      <div className="grid gap-4">
        {disputes.length === 0 ? (
          <Card>
            <EmptyState
              title="No disputes"
              description="Opened disputes and judicial escalation cases appear here."
            />
          </Card>
        ) : (
          disputes.map((dispute) => (
            <Card key={dispute.id}>
              <CardContent className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-violet-50 text-violet-700">
                  {dispute.status === "COURT_REFERRED" ? (
                    <Gavel className="size-5" />
                  ) : (
                    <MessageSquareWarning className="size-5" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-mono text-xs font-bold text-[#07182C]">
                      {dispute.caseNumber}
                    </p>
                    <StatusBadge status={dispute.status} />
                  </div>
                  <p className="mt-1.5 text-sm font-semibold text-slate-900">{dispute.subject}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {dispute.guaranteeReference} · {dispute.type}
                  </p>
                </div>
                <div className="flex items-center gap-5 text-xs">
                  <div>
                    <p className="text-slate-400">Evidence</p>
                    <p className="mt-1 flex items-center gap-1 font-semibold text-slate-700">
                      <FileKey2 className="size-3.5" />
                      {dispute.evidenceCount} items
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">Next action</p>
                    <p className="mt-1 max-w-48 truncate font-semibold text-slate-700">
                      {dispute.nextAction}
                    </p>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setRoomTab("messages");
                    setActiveDispute(dispute);
                  }}
                >
                  Open case room
                </Button>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      <DetailDrawer
        open={open}
        onClose={() => setOpen(false)}
        title="Open a dispute"
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!subject.trim() || guarantees.length === 0}
              loading={busyAction === "create-dispute"}
              onClick={() => void submit()}
            >
              <ShieldAlert className="size-4" />
              Create dispute
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          <Field label="Related guarantee" required>
            <Select
              value={guaranteeId || guarantees[0]?.id || ""}
              onChange={(e) => setGuaranteeId(e.target.value)}
            >
              {guarantees.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.reference} · {g.type}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Dispute type" required>
            <Select value={disputeType} onChange={(e) => setDisputeType(e.target.value)}>
              <option value="Claim dispute">Claim dispute</option>
              <option value="Authenticity dispute">Authenticity dispute</option>
              <option value="Amount dispute">Amount dispute</option>
              <option value="Expiry dispute">Expiry dispute</option>
              <option value="Technical / integration dispute">Technical / integration dispute</option>
            </Select>
          </Field>
          <Field label="Subject" required>
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
          </Field>
          <Field label="Description">
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
        </div>
      </DetailDrawer>

      <DetailDrawer
        open={currentDispute !== null}
        onClose={() => setActiveDispute(null)}
        title={currentDispute ? `${currentDispute.caseNumber} · Case Room` : ""}
        description={currentDispute?.subject}
        size="lg"
        footer={
          <Button variant="outline" onClick={() => setActiveDispute(null)}>
            Close
          </Button>
        }
      >
        {currentDispute ? (
          <div className="space-y-5">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-bold text-[#07182C]">
                  {currentDispute.guaranteeReference}
                </span>
                <StatusBadge status={currentStatus} />
              </div>
              <p><span className="text-slate-500">Applicant:</span> <strong>{currentDispute.applicant}</strong></p>
              <p><span className="text-slate-500">Beneficiary:</span> <strong>{currentDispute.beneficiary}</strong></p>
              <p><span className="text-slate-500">Issuer:</span> <strong>{currentDispute.bank}</strong></p>
              {detail?.resolutionSummary || currentDispute.nextAction ? (
                <p>
                  <span className="text-slate-500">Resolution / status note:</span>{" "}
                  <strong>{detail?.resolutionSummary || currentDispute.nextAction}</strong>
                </p>
              ) : null}
            </div>

            <Tabs
              value={roomTab}
              onValueChange={setRoomTab}
              tabs={[
                { value: "messages", label: `Messages (${detail?.messages?.length ?? 0})` },
                { value: "evidence", label: `Evidence (${detail?.evidence?.length ?? currentDispute.evidenceCount})` },
                { value: "decisions", label: `Decisions (${detail?.decisions?.length ?? 0})` },
                { value: "workflow", label: "Workflow & history" },
              ]}
            />

            {roomTab === "messages" ? (
              <div className="space-y-4">
                <div className="max-h-64 space-y-2.5 overflow-y-auto pr-1">
                  {(detail?.messages ?? []).length === 0 ? (
                    <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                      No case room messages recorded yet.
                    </p>
                  ) : (
                    (detail?.messages ?? []).map((m) => (
                      <div key={m.id} className="rounded-lg border border-slate-200 bg-white p-3 text-xs">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span className="font-semibold text-slate-800">
                            {m.sender_name || m.sender_email || "Party representative"}
                          </span>
                          <span>
                            {m.confidentiality} · {String(m.created_at).slice(0, 16).replace("T", " ")}
                          </span>
                        </div>
                        <p className="mt-1.5 text-slate-700 leading-5">{m.message}</p>
                      </div>
                    ))
                  )}
                </div>
                {!isRegulator && !isClosed ? (
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <Field label="Post formal case room communication">
                      <Textarea
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        placeholder="Enter case statement or response for involved parties..."
                      />
                    </Field>
                    <Button
                      size="sm"
                      disabled={!message.trim()}
                      loading={busyAction === "dispute-msg-" + currentDispute.id}
                      onClick={() => void handlePostMessage()}
                    >
                      <Send className="size-4" />
                      Post message
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : null}

            {roomTab === "evidence" ? (
              <div className="space-y-4">
                <div className="max-h-64 space-y-2.5 overflow-y-auto pr-1">
                  {(detail?.evidence ?? []).length === 0 && disputeDocs.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                      No evidence items registered yet.
                    </p>
                  ) : (
                    <>
                      {(detail?.evidence ?? []).map((e) => (
                        <div key={e.id} className="rounded-lg border border-slate-200 bg-white p-3 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900">{e.title}</span>
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                              {e.category}
                            </span>
                          </div>
                          {e.description ? (
                            <p className="mt-1 text-slate-600">{e.description}</p>
                          ) : null}
                          <p className="mt-1.5 font-mono text-[10px] text-slate-400">
                            SHA-256: {e.integrity_hash.slice(0, 24)}… ·{" "}
                            {e.submitted_by_name || "Party"} · {String(e.created_at).slice(0, 10)}
                          </p>
                        </div>
                      ))}
                      {disputeDocs.map((doc) => (
                        <DocumentCard
                          key={doc.id}
                          document={{
                            id: doc.id,
                            name: doc.originalFilename,
                            category: doc.category,
                            size: `${Math.max(1, Math.round(doc.sizeBytes / 1024))} KB`,
                            date: doc.createdAt ? doc.createdAt.slice(0, 10) : "—",
                            status: doc.sha256Hash ? "Verified" : "Pending",
                          }}
                          onDownload={() =>
                            void downloadDocument(doc.id, doc.originalFilename).catch((err) =>
                              addToast(
                                "Download failed",
                                err instanceof Error ? err.message : "Could not download file.",
                                "danger",
                              ),
                            )
                          }
                        />
                      ))}
                    </>
                  )}
                </div>
                {!isRegulator && !isClosed ? (
                  <div className="space-y-3 border-t border-slate-100 pt-3">
                    <Field label="Evidence category">
                      <Select
                        value={evidenceCategory}
                        onChange={(e) => setEvidenceCategory(e.target.value)}
                      >
                        <option value="Documentary Evidence">Documentary Evidence</option>
                        <option value="Contract / Amendment">Contract / Amendment</option>
                        <option value="Demand Correspondence">Demand Correspondence</option>
                        <option value="Court / Arbitration Filing">Court / Arbitration Filing</option>
                      </Select>
                    </Field>
                    <Field label="Evidence title" required>
                      <Input
                        value={evidenceTitle}
                        onChange={(e) => setEvidenceTitle(e.target.value)}
                        placeholder="e.g. Signed Notice of Default"
                      />
                    </Field>
                    <Field label="Notes">
                      <Textarea
                        value={evidenceDesc}
                        onChange={(e) => setEvidenceDesc(e.target.value)}
                        placeholder="Summary of relevance to the dispute..."
                      />
                    </Field>
                    <Field label="Attach file (optional)">
                      <Input
                        type="file"
                        accept=".pdf,.png,.jpg,.jpeg,.docx,.txt"
                        onChange={(e) => setEvidenceFile(e.target.files?.[0] ?? null)}
                      />
                    </Field>
                    <Button
                      size="sm"
                      disabled={evidenceTitle.trim().length < 2}
                      loading={busyAction === "dispute-evidence-" + currentDispute.id}
                      onClick={() => void handleAddEvidence()}
                    >
                      <Upload className="size-4" />
                      Submit evidence
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : null}

            {roomTab === "decisions" ? (
              <div className="space-y-4">
                <div className="max-h-64 space-y-2.5 overflow-y-auto pr-1">
                  {(detail?.decisions ?? []).length === 0 ? (
                    <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                      No dispute decisions have been issued yet.
                    </p>
                  ) : (
                    (detail?.decisions ?? []).map((d) => (
                      <div key={d.id} className="rounded-lg border border-slate-200 bg-white p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">{d.decision}</span>
                          <div className="flex items-center gap-1.5">
                            {d.is_appeal ? <StatusBadge status="APPEALED" /> : null}
                            {d.is_final ? <StatusBadge status="CLOSED" /> : null}
                          </div>
                        </div>
                        <p className="mt-1.5 text-slate-700">{d.reason}</p>
                        {d.outcome ? (
                          <p className="mt-1 text-[11px] font-medium text-slate-600">
                            Outcome: {d.outcome}
                          </p>
                        ) : null}
                        <p className="mt-1 text-[11px] text-slate-400">
                          {d.decided_by_name || "Reviewer"} · {String(d.created_at).slice(0, 10)}
                        </p>
                      </div>
                    ))
                  )}
                </div>
                {canDecideDispute && (!isClosed || isAppeal) ? (
                  <div className="space-y-3 border-t border-slate-100 pt-3">
                    <Field label="Decision" required>
                      <Input
                        value={decisionLabel}
                        onChange={(e) => setDecisionLabel(e.target.value)}
                      />
                    </Field>
                    <Field label="Outcome summary (optional)">
                      <Input
                        value={decisionOutcome}
                        onChange={(e) => setDecisionOutcome(e.target.value)}
                        placeholder="e.g. Claim demand upheld / Guarantee remains enforceable"
                      />
                    </Field>
                    <Field label="Reasoning" required>
                      <Textarea
                        value={decisionReason}
                        onChange={(e) => setDecisionReason(e.target.value)}
                        placeholder="Formal rationale for decision or appeal..."
                      />
                    </Field>
                    <div className="flex flex-wrap gap-4">
                      <Checkbox
                        checked={isFinal}
                        onChange={setIsFinal}
                        label="Final & close dispute"
                      />
                      <Checkbox
                        checked={isAppeal}
                        onChange={setIsAppeal}
                        label="Record as appeal"
                      />
                    </div>
                    <Button
                      size="sm"
                      disabled={decisionLabel.trim().length < 2 || decisionReason.trim().length < 5}
                      loading={busyAction === "dispute-decision-" + currentDispute.id}
                      onClick={() => void handleDecide()}
                    >
                      <Scale className="size-4" />
                      Record decision
                    </Button>
                  </div>
                ) : isClosed && canDecideDispute ? (
                  <div className="border-t border-slate-100 pt-3">
                    <Button variant="outline" size="sm" onClick={() => setIsAppeal(true)}>
                      Reopen via appeal
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : null}

            {roomTab === "workflow" ? (
              <div className="space-y-5">
                <div className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={currentStatus} />
                    {detail?.legalHoldReference ? (
                      <StatusBadge status="LEGAL_HOLD" label={`Hold ${detail.legalHoldReference}`} />
                    ) : linkedHold ? (
                      <StatusBadge status={linkedHold.status} label={`Hold ${linkedHold.reference}`} />
                    ) : null}
                    {detail?.judicialCaseReference ? (
                      <StatusBadge status="COURT_REFERRED" label={detail.judicialCaseReference} />
                    ) : null}
                  </div>
                  <p>
                    <span className="text-slate-500">Assigned officer:</span>{" "}
                    <strong>{detail?.assignedToName ?? "Unassigned"}</strong>
                  </p>
                  <p>
                    <span className="text-slate-500">Response deadline:</span>{" "}
                    <strong>{detail?.responseDeadline ? String(detail.responseDeadline).slice(0, 10) : "Not set"}</strong>
                    {detail?.responseSubmittedAt ? (
                      <span className="ml-2 text-slate-500">
                        · Submitted {String(detail.responseSubmittedAt).slice(0, 10)}
                      </span>
                    ) : null}
                  </p>
                  {detail?.escalationReason ? (
                    <p>
                      <span className="text-slate-500">Escalation:</span>{" "}
                      <strong>{detail.escalationReason}</strong>
                    </p>
                  ) : null}
                  {detail?.closureReason ? (
                    <p>
                      <span className="text-slate-500">Closure:</span>{" "}
                      <strong>{detail.closureReason}</strong>
                    </p>
                  ) : null}
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Parties</h3>
                  {(detail?.parties ?? []).length === 0 ? (
                    <p className="mt-1 text-xs text-slate-500">No parties recorded.</p>
                  ) : (
                    <ul className="mt-2 grid gap-2 sm:grid-cols-3">
                      {(detail?.parties ?? []).map((party) => (
                        <li key={party.id} className="rounded-lg border border-slate-200 p-3 text-xs">
                          <p className="font-semibold text-slate-800">{party.partyRole.replaceAll("_", " ")}</p>
                          <p className="mt-1 text-slate-600">{party.displayName}</p>
                          {party.institutionName ? (
                            <p className="text-slate-500">{party.institutionName}</p>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Status history</h3>
                  {(detail?.statusHistory ?? []).length === 0 ? (
                    <p className="mt-1 text-xs text-slate-500">No status transitions recorded.</p>
                  ) : (
                    <ol className="mt-2 space-y-2 border-l border-slate-200 pl-4">
                      {(detail?.statusHistory ?? []).map((entry) => (
                        <li key={entry.id} className="text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge status={entry.toStatus} />
                            <span className="text-slate-500">
                              {entry.fromStatus ? `${entry.fromStatus} → ` : ""}
                              {entry.toStatus}
                            </span>
                            <span className="text-slate-400">
                              {String(entry.createdAt).slice(0, 16).replace("T", " ")}
                            </span>
                          </div>
                          <p className="mt-0.5 text-slate-600">
                            {entry.actorName ?? "System"}
                            {entry.reason ? ` · ${entry.reason}` : ""}
                          </p>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>

                {canManageDispute && !["CLOSED", "COURT_REFERRED"].includes(currentStatus) ? (
                  <div className="space-y-4 border-t border-slate-100 pt-4">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">Advance workflow</h3>
                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        <Field label="Target status">
                          <Select value={transitionTarget} onChange={(e) => setTransitionTarget(e.target.value)}>
                            <option value="UNDER_REVIEW">Under review</option>
                            <option value="RESPONSE_REQUIRED">Response required</option>
                            <option value="RESPONSE_SUBMITTED">Response submitted</option>
                            <option value="RESOLVED">Resolved</option>
                          </Select>
                        </Field>
                        <Field label="Response deadline (optional)">
                          <Input
                            type="date"
                            value={responseDeadline}
                            onChange={(e) => setResponseDeadline(e.target.value)}
                          />
                        </Field>
                      </div>
                      <Field label="Transition note" className="mt-2">
                        <Textarea
                          rows={2}
                          value={transitionNote}
                          onChange={(e) => setTransitionNote(e.target.value)}
                          placeholder="Reason for the status change."
                        />
                      </Field>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          loading={workflowBusy === "transition"}
                          onClick={() => void handleTransition()}
                        >
                          Apply transition
                        </Button>
                        {["RESOLVED", "UNDER_REVIEW", "ESCALATED"].includes(currentStatus) ? (
                          <Button
                            size="sm"
                            variant="outline"
                            loading={workflowBusy === "close"}
                            onClick={() => void handleClose()}
                          >
                            Close dispute
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    {currentStatus === "RESPONSE_REQUIRED" ? (
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">Submit party response</h3>
                        <Field label="Response" className="mt-2">
                          <Textarea
                            rows={3}
                            value={responseText}
                            onChange={(e) => setResponseText(e.target.value)}
                            placeholder="Counterparty response to the raised dispute."
                          />
                        </Field>
                        <Button
                          className="mt-2"
                          size="sm"
                          loading={workflowBusy === "response"}
                          disabled={responseText.trim().length < 3}
                          onClick={() => void handleResponse()}
                        >
                          Submit response
                        </Button>
                      </div>
                    ) : null}

                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">Escalate</h3>
                      <Field label="Escalation reason" className="mt-2">
                        <Textarea
                          rows={2}
                          value={escalationReason}
                          onChange={(e) => setEscalationReason(e.target.value)}
                          placeholder="Why does this matter require senior or judicial escalation?"
                        />
                      </Field>
                      <Button
                        className="mt-2"
                        size="sm"
                        variant="outline"
                        loading={workflowBusy === "escalate"}
                        disabled={escalationReason.trim().length < 10}
                        onClick={() => void handleEscalation()}
                      >
                        Escalate dispute
                      </Button>
                    </div>

                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">Assign officer</h3>
                      <Field label="Officer email" className="mt-2">
                        <Input
                          value={assigneeEmail}
                          onChange={(e) => setAssigneeEmail(e.target.value)}
                          placeholder="officer@issuer.example"
                        />
                      </Field>
                      <Button
                        className="mt-2"
                        size="sm"
                        variant="outline"
                        loading={workflowBusy === "assign"}
                        disabled={!assigneeEmail.trim()}
                        onClick={() => void handleAssign()}
                      >
                        Assign
                      </Button>
                    </div>

                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">Restricted internal note</h3>
                      <Field label="Internal note" className="mt-2">
                        <Textarea
                          rows={2}
                          value={internalNote}
                          onChange={(e) => setInternalNote(e.target.value)}
                          placeholder="Visible only to the issuing institution and platform operators."
                        />
                      </Field>
                      <Button
                        className="mt-2"
                        size="sm"
                        variant="outline"
                        loading={workflowBusy === "internal-note"}
                        disabled={!internalNote.trim()}
                        onClick={() => void handleInternalNote()}
                      >
                        Add internal note
                      </Button>
                    </div>
                  </div>
                ) : null}

                {canCreateHold && !detail?.legalHoldId && detail?.guaranteeId ? (
                  <div className="space-y-3 border-t border-slate-100 pt-4">
                    <h3 className="text-sm font-semibold text-slate-900">Place legal hold</h3>
                    <p className="text-xs text-slate-500">
                      A hold is submitted for independent approval. It blocks release, refund, and document modification once active.
                    </p>
                    <Field label="Requesting authority" required>
                      <Input
                        value={holdAuthority}
                        onChange={(e) => setHoldAuthority(e.target.value)}
                        placeholder="Court, regulator, or law-enforcement body"
                      />
                    </Field>
                    <Field label="Reason" required>
                      <Textarea
                        rows={2}
                        value={holdReason}
                        onChange={(e) => setHoldReason(e.target.value)}
                        placeholder="Legal basis for the hold."
                      />
                    </Field>
                    <Field label="Effective date" required>
                      <Input
                        type="date"
                        value={holdEffectiveDate}
                        onChange={(e) => setHoldEffectiveDate(e.target.value)}
                      />
                    </Field>
                    <Button
                      size="sm"
                      loading={workflowBusy === "create-hold"}
                      disabled={holdReason.trim().length < 10 || holdAuthority.trim().length < 2}
                      onClick={() => void handleCreateHold()}
                    >
                      Submit legal hold
                    </Button>
                  </div>
                ) : null}

                {canReferToCourt && !detail?.judicialCaseId && ["UNDER_REVIEW", "RESPONSE_SUBMITTED", "ESCALATED"].includes(currentStatus) ? (
                  <div className="space-y-3 border-t border-slate-100 pt-4">
                    <h3 className="text-sm font-semibold text-slate-900">Refer to court</h3>
                    <p className="text-xs text-slate-500">
                      Records an internal judicial referral. External court integration is not configured; no court decision is fabricated.
                    </p>
                    <Field label="Court name" required>
                      <Input
                        value={referralCourt}
                        onChange={(e) => setReferralCourt(e.target.value)}
                        placeholder="e.g. Federal High Court, Commercial Division"
                      />
                    </Field>
                    <Field label="Court case number">
                      <Input
                        value={referralCaseNumber}
                        onChange={(e) => setReferralCaseNumber(e.target.value)}
                        placeholder="If allocated by the court"
                      />
                    </Field>
                    <Field label="Referral notes">
                      <Textarea
                        rows={2}
                        value={referralNotes}
                        onChange={(e) => setReferralNotes(e.target.value)}
                      />
                    </Field>
                    <Button
                      size="sm"
                      loading={workflowBusy === "referral"}
                      disabled={!referralCourt.trim()}
                      onClick={() => void handleReferral()}
                    >
                      <Gavel className="size-4" />
                      Record court referral
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </DetailDrawer>
    </>
  );
}
