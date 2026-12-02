"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Download,
  FileCheck2,
  FileLock2,
  FileSearch,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form-controls";
import { Modal } from "@/components/ui/modal";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState } from "@/components/shared/states";
import { useDemo } from "@/store/demo-store";
import { hasPermission } from "@/config/permissions";
import { guaranteeService } from "@/services/guarantee.service";
import {
  evidenceService,
  legalHoldService,
  type EvidenceDetail,
  type EvidenceRecord,
  type IntegrityResult,
  type LegalHold,
} from "@/services/legal.service";
import type { Guarantee } from "@/types";

const CATEGORIES = [
  "CONTRACT",
  "AMENDMENT",
  "DEMAND_CORRESPONDENCE",
  "COURT_FILING",
  "IDENTITY",
  "FINANCIAL_RECORD",
  "TECHNICAL_RECORD",
  "OTHER",
];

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

function formatBytes(bytes: number): string {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}

export function EvidencePage() {
  const { role, disputes, addToast } = useDemo();
  const canUpload = hasPermission(role, "evidence", "create");
  const canDelete = hasPermission(role, "evidence", "delete");
  const canVerify = hasPermission(role, "evidence", "verify") || hasPermission(role, "evidence", "read");

  const [records, setRecords] = useState<EvidenceRecord[]>([]);
  const [guarantees, setGuarantees] = useState<Guarantee[]>([]);
  const [holds, setHolds] = useState<LegalHold[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ACTIVE");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [selected, setSelected] = useState<EvidenceDetail | null>(null);
  const [integrity, setIntegrity] = useState<IntegrityResult | null>(null);
  const [voidReason, setVoidReason] = useState("");

  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("CONTRACT");
  const [description, setDescription] = useState("");
  const [guaranteeId, setGuaranteeId] = useState("");
  const [disputeId, setDisputeId] = useState("");
  const [legalHoldId, setLegalHoldId] = useState("");
  const [retentionUntil, setRetentionUntil] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [evidenceRes, guaranteeRes, holdRes] = await Promise.all([
        evidenceService.list({ status: statusFilter || undefined }),
        guaranteeService.list().catch(() => []),
        legalHoldService.list().catch(() => ({ content: [], totalElements: 0 })),
      ]);
      setRecords(evidenceRes.content);
      setGuarantees(guaranteeRes);
      setHolds(holdRes.content);
      setGuaranteeId((prev) => prev || guaranteeRes[0]?.id || "");
    } catch (cause) {
      addToast(
        "Could not load evidence repository",
        cause instanceof Error ? cause.message : "Please retry.",
        "danger",
      );
    } finally {
      setLoading(false);
    }
  }, [addToast, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return records;
    return records.filter((record) =>
      [record.reference, record.title, record.document.originalFilename, record.guaranteeReference, record.disputeReference]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query)),
    );
  }, [records, search]);

  async function openDetail(record: EvidenceRecord) {
    setIntegrity(null);
    setVoidReason("");
    setBusy(record.id);
    try {
      const detail = await evidenceService.get(record.id);
      setSelected(detail);
    } catch (cause) {
      addToast(
        "Could not load evidence detail",
        cause instanceof Error ? cause.message : "Please retry.",
        "danger",
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleUpload() {
    if (!file) {
      addToast("File required", "Attach the evidence file to register.", "warning");
      return;
    }
    if (!title.trim()) {
      addToast("Title required", "Give this evidence a descriptive title.", "warning");
      return;
    }
    if (!guaranteeId && !disputeId) {
      addToast("Link required", "Select a guarantee or dispute.", "warning");
      return;
    }
    setBusy("upload");
    try {
      const result = await evidenceService.upload(file, {
        guaranteeId: guaranteeId || undefined,
        disputeId: disputeId || undefined,
        legalHoldId: legalHoldId || undefined,
        category,
        title: title.trim(),
        description: description.trim() || undefined,
        retentionUntil: retentionUntil || undefined,
      });
      addToast(
        result.duplicate ? "Duplicate evidence detected" : "Evidence registered",
        result.message ?? `${result.evidence.reference} was stored with a SHA-256 digest.`,
        result.duplicate ? "warning" : "success",
      );
      setUploadOpen(false);
      setFile(null);
      setTitle("");
      setDescription("");
      setRetentionUntil("");
      await load();
    } catch (cause) {
      addToast(
        "Upload failed",
        cause instanceof Error ? cause.message : "Please retry.",
        "danger",
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleVerify(id: string) {
    setBusy(`verify-${id}`);
    try {
      const result = await evidenceService.verify(id);
      setIntegrity(result);
      addToast(
        result.intact ? "Integrity verified" : "Integrity check failed",
        result.intact
          ? "Stored file matches the recorded SHA-256 digest."
          : `Expected ${result.expectedHash.slice(0, 16)}… but found ${result.actualHash?.slice(0, 16) ?? "no file"}.`,
        result.intact ? "success" : "danger",
      );
    } catch (cause) {
      addToast(
        "Verification failed",
        cause instanceof Error ? cause.message : "Please retry.",
        "danger",
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleDownload(record: EvidenceRecord) {
    setBusy(`download-${record.id}`);
    try {
      await evidenceService.download(record);
      addToast("Authorized download started", "The access was written to the evidence access log.", "success");
    } catch (cause) {
      addToast(
        "Download denied",
        cause instanceof Error ? cause.message : "Please retry.",
        "danger",
      );
    } finally {
      setBusy(null);
      if (selected) await openDetail(selected);
    }
  }

  async function handleVoid(id: string) {
    if (voidReason.trim().length < 5) {
      addToast("Reason required", "Provide at least 5 characters for the void reason.", "warning");
      return;
    }
    setBusy(`void-${id}`);
    try {
      const detail = await evidenceService.void(id, voidReason.trim());
      setSelected(detail);
      addToast("Evidence voided", "The record is retained and marked void; the file is not deleted.", "success");
      await load();
    } catch (cause) {
      addToast(
        "Void rejected",
        cause instanceof Error ? cause.message : "Please retry.",
        "danger",
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Legal & Compliance"
        title="Evidence Repository"
        description="Immutable evidence records with SHA-256 integrity, controlled downloads, retention, and hold association."
        actions={
          <>
            <Button variant="outline" onClick={() => void load()} disabled={loading}>
              <RefreshCw className="size-4" />
              Refresh
            </Button>
            {canUpload ? (
              <Button onClick={() => setUploadOpen(true)}>
                <Upload className="size-4" />
                Register evidence
              </Button>
            ) : null}
          </>
        }
      />

      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <FileSearch className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search reference, title, filename, matter…"
                className="pl-9"
              />
            </div>
            <Select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              options={[
                { value: "ACTIVE", label: "Active" },
                { value: "VOID", label: "Void" },
                { value: "", label: "All statuses" },
              ]}
              className="sm:w-44"
            />
          </div>
          <p className="text-xs text-slate-500">{visible.length} record(s)</p>
        </div>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-8 text-sm text-slate-500">Loading evidence…</div>
          ) : visible.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No evidence records"
                description="Registered evidence appears here with its digest, links, and access history."
              />
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {visible.map((record) => (
                <li key={record.id}>
                  <button
                    type="button"
                    onClick={() => void openDetail(record)}
                    className="flex w-full flex-col gap-3 p-4 text-left transition hover:bg-slate-50 lg:flex-row lg:items-center"
                  >
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                      <FileLock2 className="size-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-950">{record.title}</span>
                        <StatusBadge status={record.status} />
                        {record.legalHoldReference ? <StatusBadge status="LEGAL_HOLD" label={`Hold ${record.legalHoldReference}`} /> : null}
                      </div>
                      <p className="mt-1 text-sm text-slate-600">
                        {record.reference} · {record.category.replaceAll("_", " ")} ·{" "}
                        {record.guaranteeReference ?? record.disputeReference ?? "Unlinked"}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {record.document.originalFilename ?? "No file"} ·{" "}
                        {formatBytes(record.document.sizeBytes)} · SHA-256{" "}
                        {record.document.sha256Hash?.slice(0, 16) ?? "—"}…
                      </p>
                    </div>
                    <div className="text-xs text-slate-500">
                      <p>{formatDateTime(record.createdAt)}</p>
                      <p>Retention {record.retentionUntil ?? "Not set"}</p>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Modal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Register evidence"
        description="Uploading always creates a new immutable record. Files are never overwritten."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setUploadOpen(false)} disabled={busy === "upload"}>
              Cancel
            </Button>
            <Button onClick={() => void handleUpload()} disabled={busy === "upload"}>
              Upload & register
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          <Field label="Evidence file" required hint="PDF, PNG, JPEG, DOCX, or TXT. Maximum 10 MB.">
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.docx,.txt"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              className="block w-full rounded-lg border border-dashed border-slate-300 p-3 text-sm"
            />
          </Field>
          <Field label="Title" required>
            <Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Signed demand letter" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Category" required>
              <Select
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                options={CATEGORIES.map((value) => ({ value, label: value.replaceAll("_", " ") }))}
              />
            </Field>
            <Field label="Retention until">
              <Input type="date" value={retentionUntil} onChange={(event) => setRetentionUntil(event.target.value)} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Guarantee link">
              <Select
                value={guaranteeId}
                onChange={(event) => setGuaranteeId(event.target.value)}
                options={guarantees.map((g) => ({ value: g.id, label: `${g.reference} · ${g.applicant}` }))}
                placeholder="No guarantee link"
              />
            </Field>
            <Field label="Dispute link">
              <Select
                value={disputeId}
                onChange={(event) => setDisputeId(event.target.value)}
                options={disputes.map((d) => ({ value: d.id, label: `${d.caseNumber} · ${d.subject}` }))}
                placeholder="No dispute link"
              />
            </Field>
          </div>
          <Field label="Associate with legal hold">
            <Select
              value={legalHoldId}
              onChange={(event) => setLegalHoldId(event.target.value)}
              options={holds
                .filter((hold) => ["ACTIVE", "UNDER_REVIEW", "RELEASE_REQUESTED"].includes(hold.status))
                .map((hold) => ({ value: hold.id, label: `${hold.reference} · ${hold.guaranteeReference ?? ""}` }))}
              placeholder="No hold association"
            />
          </Field>
          <Field label="Description">
            <Textarea
              rows={3}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Describe what this evidence demonstrates and its source."
            />
          </Field>
        </div>
      </Modal>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Evidence ${selected.reference}` : "Evidence"}
        description={selected ? selected.title : undefined}
        size="lg"
        footer={<Button variant="outline" onClick={() => setSelected(null)}>Close</Button>}
      >
        {selected ? (
          <div className="grid gap-5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={selected.status} />
              {selected.legalHoldReference ? (
                <StatusBadge status="LEGAL_HOLD" label={`Hold ${selected.legalHoldReference}`} />
              ) : null}
              <span className="text-xs text-slate-500">Uploaded {formatDateTime(selected.createdAt)}</span>
            </div>

            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium text-slate-500">Original filename</dt>
                <dd className="mt-1 break-all text-slate-800">{selected.document.originalFilename ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">MIME / size</dt>
                <dd className="mt-1 text-slate-800">
                  {selected.document.mimeType ?? "—"} · {formatBytes(selected.document.sizeBytes)}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs font-medium text-slate-500">SHA-256</dt>
                <dd className="mt-1 break-all font-mono text-xs text-slate-800">
                  {selected.document.sha256Hash ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Guarantee</dt>
                <dd className="mt-1 text-slate-800">{selected.guaranteeReference ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Dispute / judicial case</dt>
                <dd className="mt-1 text-slate-800">
                  {selected.disputeReference ?? "—"} {selected.judicialCaseReference ? `· ${selected.judicialCaseReference}` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Registered by</dt>
                <dd className="mt-1 text-slate-800">{selected.registeredByName ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Retention until</dt>
                <dd className="mt-1 text-slate-800">{selected.retentionUntil ?? "Not set"}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs font-medium text-slate-500">Description</dt>
                <dd className="mt-1 text-slate-800">{selected.description ?? "—"}</dd>
              </div>
            </dl>

            <div className="flex flex-wrap gap-2">
              {selected.status === "ACTIVE" ? (
                <Button size="sm" variant="outline" onClick={() => void handleDownload(selected)} disabled={busy === `download-${selected.id}`}>
                  <Download className="size-4" />
                  Authorized download
                </Button>
              ) : null}
              {canVerify ? (
                <Button size="sm" variant="outline" onClick={() => void handleVerify(selected.id)} disabled={busy === `verify-${selected.id}`}>
                  <ShieldCheck className="size-4" />
                  Verify integrity
                </Button>
              ) : null}
            </div>

            {integrity ? (
              <div
                className={
                  "rounded-lg border p-3 text-sm " +
                  (integrity.intact
                    ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                    : "border-rose-200 bg-rose-50 text-rose-900")
                }
              >
                <p className="font-medium">{integrity.intact ? "File integrity verified" : "Integrity mismatch detected"}</p>
                <p className="mt-1 break-all font-mono text-xs">Expected: {integrity.expectedHash}</p>
                <p className="mt-1 break-all font-mono text-xs">Actual: {integrity.actualHash ?? "file missing"}</p>
              </div>
            ) : null}

            {selected.activeLegalHold ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                <p className="font-medium">Active legal hold {selected.activeLegalHold.reference}</p>
                <p className="mt-1 text-xs">
                  {selected.activeLegalHold.reason} · {selected.activeLegalHold.requesting_authority}
                </p>
                <p className="mt-1 text-xs">Deletion and document versioning are suspended.</p>
              </div>
            ) : null}

            <div>
              <h3 className="text-sm font-semibold text-slate-900">Access history</h3>
              {selected.accessHistory.length > 0 ? (
                <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {selected.accessHistory.map((entry) => (
                    <li key={entry.id} className="flex items-start justify-between gap-3 p-3 text-sm">
                      <div>
                        <p className="font-medium text-slate-800">{entry.action}</p>
                        <p className="text-xs text-slate-500">
                          {entry.actorName ?? "System"}
                          {entry.actorInstitutionName ? ` · ${entry.actorInstitutionName}` : ""}
                          {entry.detail ? ` · ${entry.detail}` : ""}
                        </p>
                      </div>
                      <div className="text-right">
                        <StatusBadge status={entry.outcome} />
                        <p className="mt-1 text-xs text-slate-500">{formatDateTime(entry.createdAt)}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-slate-500">No access events recorded.</p>
              )}
            </div>

            {canDelete && selected.status === "ACTIVE" ? (
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-sm font-medium text-slate-800">Void evidence (retained, never deleted)</p>
                <Field label="Void reason" className="mt-2">
                  <Textarea
                    rows={2}
                    value={voidReason}
                    onChange={(event) => setVoidReason(event.target.value)}
                    placeholder="Explain why this evidence record should be voided."
                  />
                </Field>
                <Button
                  className="mt-2"
                  size="sm"
                  variant="outline"
                  disabled={busy === `void-${selected.id}`}
                  onClick={() => void handleVoid(selected.id)}
                >
                  <Trash2 className="size-4" />
                  Void record
                </Button>
              </div>
            ) : null}

            <p className="flex items-center gap-2 text-xs text-slate-500">
              <FileCheck2 className="size-4" />
              Evidence is immutable. The binary stays in private storage and is only served through short-lived authorized downloads.
            </p>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
