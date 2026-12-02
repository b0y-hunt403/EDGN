"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  FileLock2,
  Gavel,
  Plus,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form-controls";
import { Modal } from "@/components/ui/modal";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tabs } from "@/components/ui/tabs";
import { EmptyState } from "@/components/shared/states";
import { useDemo } from "@/store/demo-store";
import { hasPermission } from "@/config/permissions";
import { guaranteeService } from "@/services/guarantee.service";
import {
  legalHoldService,
  type LegalHold,
  type LegalHoldStatus,
} from "@/services/legal.service";
import type { Guarantee } from "@/types";

function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

const HOLD_TYPES = [
  "COURT_ORDER",
  "REGULATOR_DIRECTION",
  "LAW_ENFORCEMENT",
  "INTERNAL_LEGAL",
  "OTHER",
];

export function LegalHoldsPage() {
  const { role, currentUser, addToast } = useDemo();
  const canCreate = hasPermission(role, "legalhold", "create");
  const canApprove = hasPermission(role, "legalhold", "approve");
  const canReview = hasPermission(role, "legalhold", "review");

  const [holds, setHolds] = useState<LegalHold[]>([]);
  const [guarantees, setGuarantees] = useState<Guarantee[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<LegalHold | null>(null);

  const [guaranteeId, setGuaranteeId] = useState("");
  const [reason, setReason] = useState("");
  const [holdType, setHoldType] = useState("COURT_ORDER");
  const [authority, setAuthority] = useState("");
  const [authorityReference, setAuthorityReference] = useState("");
  const [effectiveDate, setEffectiveDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [reviewDate, setReviewDate] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [submitNow, setSubmitNow] = useState(true);

  const [decisionReason, setDecisionReason] = useState("");
  const [releaseReason, setReleaseReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [holdRes, guaranteeRes] = await Promise.all([
        legalHoldService.list(),
        guaranteeService.list().catch(() => []),
      ]);
      setHolds(holdRes.content);
      setGuarantees(guaranteeRes);
      setGuaranteeId((prev) => prev || guaranteeRes[0]?.id || "");
    } catch (cause) {
      addToast(
        "Could not load legal holds",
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

  const filtered = useMemo(() => {
    if (tab === "approval") return holds.filter((h) => h.status === "PENDING_APPROVAL");
    if (tab === "active")
      return holds.filter((h) => ["ACTIVE", "UNDER_REVIEW", "RELEASE_REQUESTED"].includes(h.status));
    if (tab === "released") return holds.filter((h) => h.status === "RELEASED");
    return holds;
  }, [holds, tab]);

  const summary = useMemo(
    () => ({
      active: holds.filter((h) => ["ACTIVE", "UNDER_REVIEW", "RELEASE_REQUESTED"].includes(h.status)).length,
      pending: holds.filter((h) => h.status === "PENDING_APPROVAL").length,
      release: holds.filter((h) => h.status === "RELEASE_REQUESTED").length,
      released: holds.filter((h) => h.status === "RELEASED").length,
    }),
    [holds],
  );

  async function refreshSelected(id: string) {
    const detail = await legalHoldService.get(id);
    setSelected(detail);
  }

  async function handleCreate() {
    if (!guaranteeId) {
      addToast("Guarantee required", "Select the guarantee this hold applies to.", "warning");
      return;
    }
    setBusy("create");
    try {
      const created = await legalHoldService.create({
        guaranteeId,
        reason: reason.trim(),
        holdType,
        requestingAuthority: authority.trim(),
        authorityReference: authorityReference.trim() || undefined,
        effectiveDate,
        reviewDate: reviewDate || undefined,
        expiryDate: expiryDate || undefined,
        submit: submitNow,
      });
      addToast(
        submitNow ? "Hold submitted for approval" : "Hold saved as draft",
        `${created.reference} on ${created.guaranteeReference ?? "guarantee"}.`,
        "success",
      );
      setCreateOpen(false);
      setReason("");
      setAuthority("");
      setAuthorityReference("");
      setReviewDate("");
      setExpiryDate("");
      await load();
    } catch (cause) {
      addToast(
        "Could not create legal hold",
        cause instanceof Error ? cause.message : "Please retry.",
        "danger",
      );
    } finally {
      setBusy(null);
    }
  }

  async function runAction(
    id: string,
    action: () => Promise<LegalHold>,
    successTitle: string,
  ) {
    setBusy(id);
    try {
      await action();
      addToast(successTitle, "Decision recorded and audit trail updated.", "success");
      await refreshSelected(id);
      await load();
    } catch (cause) {
      addToast(
        "Action failed",
        cause instanceof Error ? cause.message : "Please retry.",
        "danger",
      );
    } finally {
      setBusy(null);
    }
  }

  function openDetail(hold: LegalHold) {
    setDecisionReason("");
    setReleaseReason("");
    setSelected(hold);
    void refreshSelected(hold.id).catch((cause) => {
      addToast(
        "Could not load hold detail",
        cause instanceof Error ? cause.message : "Please retry.",
        "danger",
      );
    });
  }

  const isRequester = selected?.requestedByUserId === currentUser.id;
  const canDecideSelected =
    canApprove && selected?.status === "PENDING_APPROVAL" && !isRequester;
  const canReleaseSelected =
    canApprove && selected?.status === "RELEASE_REQUESTED" && !isRequester;

  return (
    <>
      <PageHeader
        eyebrow="Legal & Compliance"
        title="Legal Holds"
        description="Court-induced restrictions that suspend release, refund, and document modification for a guarantee."
        actions={
          <>
            <Button variant="outline" onClick={() => void load()} disabled={loading}>
              <RefreshCw className="size-4" />
              Refresh
            </Button>
            {canCreate ? (
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="size-4" />
                New legal hold
              </Button>
            ) : null}
          </>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Active holds", value: summary.active, icon: ShieldAlert },
          { label: "Pending approval", value: summary.pending, icon: FileLock2 },
          { label: "Release requested", value: summary.release, icon: Scale },
          { label: "Released", value: summary.released, icon: ShieldCheck },
        ].map((card) => (
          <Card key={card.label}>
            <CardContent className="flex items-center gap-3 p-4">
              <div className="flex size-10 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                <card.icon className="size-5" />
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">{card.label}</p>
                <p className="text-xl font-semibold text-slate-950">{card.value}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <div className="border-b border-slate-100 p-4">
          <Tabs
            value={tab}
            onValueChange={setTab}
            tabs={[
              { value: "all", label: "All holds" },
              { value: "approval", label: "Approval queue" },
              { value: "active", label: "Active" },
              { value: "released", label: "Released" },
            ]}
          />
        </div>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-8 text-sm text-slate-500">Loading legal holds…</div>
          ) : filtered.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No legal holds"
                description="Holds recorded against guarantees appear here with their approval and release history."
              />
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {filtered.map((hold) => (
                <li key={hold.id}>
                  <button
                    type="button"
                    onClick={() => openDetail(hold)}
                    className="flex w-full flex-col gap-3 p-4 text-left transition hover:bg-slate-50 lg:flex-row lg:items-center"
                  >
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                      <Gavel className="size-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-950">{hold.reference}</span>
                        <StatusBadge status={hold.status} />
                      </div>
                      <p className="mt-1 truncate text-sm text-slate-600">
                        {hold.guaranteeReference ?? hold.guaranteeId} · {hold.requestingAuthority}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Effective {formatDate(hold.effectiveDate)}
                        {hold.reviewDate ? ` · Review ${formatDate(hold.reviewDate)}` : ""}
                        {hold.expiryDate ? ` · Expires ${formatDate(hold.expiryDate)}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>Requested by {hold.requestedByName ?? "—"}</span>
                      <span>·</span>
                      <span>{formatDateTime(hold.createdAt)}</span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create legal hold"
        description="Record the legal authority and effective window. A fresh hold does not restrict operations until it is approved and active."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={busy === "create"}>
              Cancel
            </Button>
            <Button onClick={() => void handleCreate()} disabled={busy === "create"}>
              {submitNow ? "Submit for approval" : "Save draft"}
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          <Field label="Guarantee" required>
            <Select
              value={guaranteeId}
              onChange={(event) => setGuaranteeId(event.target.value)}
              options={guarantees.map((g) => ({
                value: g.id,
                label: `${g.reference} · ${g.applicant}`,
              }))}
              placeholder="Select a guarantee"
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Hold type" required>
              <Select
                value={holdType}
                onChange={(event) => setHoldType(event.target.value)}
                options={HOLD_TYPES.map((type) => ({ value: type, label: type.replaceAll("_", " ") }))}
              />
            </Field>
            <Field label="Requesting authority" required>
              <Input
                value={authority}
                onChange={(event) => setAuthority(event.target.value)}
                placeholder="Court, regulator, or law-enforcement body"
              />
            </Field>
          </div>
          <Field label="Authority reference" hint="Order number, case reference, or directive identifier.">
            <Input
              value={authorityReference}
              onChange={(event) => setAuthorityReference(event.target.value)}
              placeholder="e.g. CIV/2026/0192"
            />
          </Field>
          <Field label="Reason" required hint="Minimum 10 characters. This is retained in the immutable audit trail.">
            <Textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Describe the legal basis for the hold."
              rows={4}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Effective date" required>
              <Input
                type="date"
                value={effectiveDate}
                onChange={(event) => setEffectiveDate(event.target.value)}
              />
            </Field>
            <Field label="Review date">
              <Input type="date" value={reviewDate} onChange={(event) => setReviewDate(event.target.value)} />
            </Field>
            <Field label="Expiry date">
              <Input type="date" value={expiryDate} onChange={(event) => setExpiryDate(event.target.value)} />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={submitNow}
              onChange={(event) => setSubmitNow(event.target.checked)}
              className="size-4 rounded border-slate-300"
            />
            Submit for authorized approval immediately
          </label>
        </div>
      </Modal>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Legal hold ${selected.reference}` : "Legal hold"}
        description={
          selected
            ? `${selected.guaranteeReference ?? selected.guaranteeId} · ${selected.requestingAuthority}`
            : undefined
        }
        size="lg"
        footer={
          <Button variant="outline" onClick={() => setSelected(null)}>
            Close
          </Button>
        }
      >
        {selected ? (
          <div className="grid gap-5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={selected.status} />
              <span className="text-xs text-slate-500">
                Effective {formatDate(selected.effectiveDate)} · Expires {formatDate(selected.expiryDate)}
              </span>
            </div>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium text-slate-500">Reason</dt>
                <dd className="mt-1 text-slate-800">{selected.reason}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Authority</dt>
                <dd className="mt-1 text-slate-800">
                  {selected.requestingAuthority}
                  {selected.authorityReference ? ` (${selected.authorityReference})` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Requested by</dt>
                <dd className="mt-1 text-slate-800">{selected.requestedByName ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Approved by</dt>
                <dd className="mt-1 text-slate-800">
                  {selected.approvedByName ?? "Pending"} {selected.approvedAt ? `· ${formatDateTime(selected.approvedAt)}` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Released by</dt>
                <dd className="mt-1 text-slate-800">
                  {selected.releasedByName ?? "Not released"} {selected.releasedAt ? `· ${formatDateTime(selected.releasedAt)}` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Last review</dt>
                <dd className="mt-1 text-slate-800">
                  {selected.lastReviewedAt ? formatDateTime(selected.lastReviewedAt) : "Not reviewed"}
                </dd>
              </div>
            </dl>

            {selected.status === "DRAFT" && canCreate ? (
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-sm text-slate-600">
                  This hold is a draft and does not restrict operations yet.
                </p>
                <Button
                  className="mt-2"
                  size="sm"
                  disabled={busy === selected.id}
                  onClick={() =>
                    void runAction(selected.id, () => legalHoldService.submit(selected.id), "Hold submitted for approval")
                  }
                >
                  Submit for approval
                </Button>
              </div>
            ) : null}

            {selected.status === "PENDING_APPROVAL" ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="text-sm font-medium text-amber-900">
                  {canDecideSelected
                    ? "Authorized decision required"
                    : "Awaiting an independent authorized approver"}
                </p>
                {canDecideSelected ? (
                  <>
                    <Field label="Decision reason" className="mt-2">
                      <Textarea
                        rows={2}
                        value={decisionReason}
                        onChange={(event) => setDecisionReason(event.target.value)}
                        placeholder="Record the basis for approval or rejection."
                      />
                    </Field>
                    <div className="mt-2 flex gap-2">
                      <Button
                        size="sm"
                        disabled={busy === selected.id}
                        onClick={() =>
                          void runAction(
                            selected.id,
                            () => legalHoldService.decide(selected.id, { decision: "APPROVE", reason: decisionReason }),
                            "Legal hold activated",
                          )
                        }
                      >
                        <CheckCircle2 className="size-4" />
                        Approve & activate
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy === selected.id}
                        onClick={() =>
                          void runAction(
                            selected.id,
                            () => legalHoldService.decide(selected.id, { decision: "REJECT", reason: decisionReason }),
                            "Legal hold rejected",
                          )
                        }
                      >
                        <XCircle className="size-4" />
                        Reject
                      </Button>
                    </div>
                  </>
                ) : null}
              </div>
            ) : null}

            {canReview && ["ACTIVE", "UNDER_REVIEW"].includes(selected.status) ? (
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-sm font-medium text-slate-800">Periodic review</p>
                <Field label="Review notes" className="mt-2">
                  <Textarea
                    rows={2}
                    value={decisionReason}
                    onChange={(event) => setDecisionReason(event.target.value)}
                    placeholder="Maintain the hold or record why release should be requested."
                  />
                </Field>
                <Field label="Release reason (only when requesting release)" className="mt-2">
                  <Input
                    value={releaseReason}
                    onChange={(event) => setReleaseReason(event.target.value)}
                    placeholder="Court order vacated / matter concluded"
                  />
                </Field>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy === selected.id}
                    onClick={() =>
                      void runAction(
                        selected.id,
                        () =>
                          legalHoldService.review(selected.id, {
                            notes: decisionReason,
                            outcome: "MAINTAIN",
                          }),
                        "Hold review recorded",
                      )
                    }
                  >
                    Maintain hold
                  </Button>
                  <Button
                    size="sm"
                    disabled={busy === selected.id}
                    onClick={() =>
                      void runAction(
                        selected.id,
                        () =>
                          legalHoldService.review(selected.id, {
                            notes: decisionReason,
                            outcome: "REQUEST_RELEASE",
                            releaseReason: releaseReason || decisionReason,
                          }),
                        "Release requested",
                      )
                    }
                  >
                    Request release
                  </Button>
                </div>
              </div>
            ) : null}

            {selected.status === "RELEASE_REQUESTED" ? (
              <div className="rounded-lg border border-sky-200 bg-sky-50 p-3">
                <p className="text-sm font-medium text-sky-900">Release authorization</p>
                <p className="mt-1 text-xs text-sky-800">
                  Release reason: {selected.releaseReason ?? "—"}
                </p>
                {canReleaseSelected ? (
                  <>
                    <Field label="Authorization reason" className="mt-2">
                      <Textarea
                        rows={2}
                        value={decisionReason}
                        onChange={(event) => setDecisionReason(event.target.value)}
                        placeholder="Independent authorization to release the hold."
                      />
                    </Field>
                    <div className="mt-2 flex gap-2">
                      <Button
                        size="sm"
                        disabled={busy === selected.id}
                        onClick={() =>
                          void runAction(
                            selected.id,
                            () =>
                              legalHoldService.decideRelease(selected.id, {
                                decision: "APPROVE",
                                reason: decisionReason,
                              }),
                            "Legal hold released",
                          )
                        }
                      >
                        Approve release
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy === selected.id}
                        onClick={() =>
                          void runAction(
                            selected.id,
                            () =>
                              legalHoldService.decideRelease(selected.id, {
                                decision: "REJECT",
                                reason: decisionReason,
                              }),
                            "Release rejected; hold remains active",
                          )
                        }
                      >
                        Reject release
                      </Button>
                    </div>
                  </>
                ) : (
                  <p className="mt-2 text-xs text-sky-800">
                    An independent authorized officer must decide this release.
                  </p>
                )}
              </div>
            ) : null}

            <div>
              <h3 className="text-sm font-semibold text-slate-900">Lifecycle history</h3>
              {selected.events && selected.events.length > 0 ? (
                <ol className="mt-2 space-y-2 border-l border-slate-200 pl-4">
                  {selected.events.map((event) => (
                    <li key={event.id} className="text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-slate-800">{event.action.replaceAll("_", " ")}</span>
                        <span className="text-xs text-slate-500">{formatDateTime(event.createdAt)}</span>
                      </div>
                      <p className="text-xs text-slate-600">
                        {event.actorName ?? "System"}
                        {event.fromStatus ? ` · ${event.fromStatus} → ${event.toStatus}` : event.toStatus ? ` · ${event.toStatus}` : ""}
                        {event.reason ? ` · ${event.reason}` : ""}
                      </p>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="mt-2 text-sm text-slate-500">No lifecycle events recorded.</p>
              )}
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900">Associated evidence</h3>
              {selected.evidence && selected.evidence.length > 0 ? (
                <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {selected.evidence.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                      <div>
                        <p className="font-medium text-slate-800">{item.title}</p>
                        <p className="text-xs text-slate-500">
                          {item.reference} · {item.category} · {item.document?.originalFilename ?? "No file"}
                        </p>
                      </div>
                      <StatusBadge status={item.status} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-slate-500">No evidence is linked to this hold yet.</p>
              )}
            </div>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
