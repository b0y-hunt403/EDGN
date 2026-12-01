"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CalendarPlus,
  CheckCircle2,
  Download,
  ExternalLink,
  FileCheck2,
  FilePenLine,
  FilePlus2,
  LockKeyhole,
  QrCode,
  ShieldCheck,
  Stamp,
  View,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { StatusProgress } from "@/components/shared/status-progress";
import { Modal } from "@/components/ui/modal";
import { PageHeader } from "@/components/shared/page-header";
import { DetailGrid } from "@/components/shared/detail-grid";
import { DetailDrawer } from "@/components/shared/detail-drawer";
import { Timeline } from "@/components/shared/timeline";
import { DocumentCard } from "@/components/shared/document-card";
import { EmptyState } from "@/components/shared/states";
import { QrMark } from "@/components/shared/qr-mark";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form-controls";
import { LifecycleDialog } from "@/features/guarantees/lifecycle-dialog";
import { GuaranteeCertificate } from "@/components/guarantee/certificate";
import { useDemo } from "@/store/demo-store";
import { cn, formatMoney } from "@/lib/utils";
import type { PortalId, TimelineEvent } from "@/types";

type DetailTab = "overview" | "activity" | "documents" | "versions";
type LifecycleKind =
  | "Extension"
  | "Amendment"
  | "Additional guarantee"
  | "Release";

export function GuaranteeDetail({
  portal,
  guaranteeId,
}: {
  portal: PortalId;
  guaranteeId: string;
}) {
  const {
    guarantees,
    documents: allDocs,
    currentUser,
    acknowledgeReceipt,
    acceptTerms,
    dischargeGuarantee,
    downloadDocument,
    fetchGuaranteeVersions,
    fetchGuaranteeHistory,
    busyAction,
    addToast,
  } = useDemo();
  const [tab, setTab] = useState<DetailTab>("overview");
  const [dialog, setDialog] = useState<LifecycleKind | null>(null);
  const [showingCertificate, setShowingCertificate] = useState(false);
  const [dischargeOpen, setDischargeOpen] = useState(false);
  const [dischargeType, setDischargeType] = useState<"RELEASE" | "EXPIRY_DISCHARGE" | "FULL_SETTLEMENT">("RELEASE");
  const [dischargeRef, setDischargeRef] = useState("");
  const [dischargeReason, setDischargeReason] = useState("");
  const [collateralReleased, setCollateralReleased] = useState(true);
  const [remoteVersions, setRemoteVersions] = useState<Array<Record<string, unknown>>>([]);
  const [remoteHistory, setRemoteHistory] = useState<Array<Record<string, unknown>>>([]);
  const router = useRouter();

  const guarantee = guarantees.find(
    (item) =>
      item.id === guaranteeId ||
      item.reference === guaranteeId ||
      item.verificationReference === guaranteeId,
  );

  useEffect(() => {
    if (!guarantee) return;
    let active = true;
    void fetchGuaranteeVersions(guarantee.id)
      .then((v) => active && setRemoteVersions(v))
      .catch(() => {});
    void fetchGuaranteeHistory(guarantee.id)
      .then((h) => active && setRemoteHistory(h))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [fetchGuaranteeHistory, fetchGuaranteeVersions, guarantee]);

  if (!guarantee) {
    return (
      <Card>
        <EmptyState
          title="Guarantee not found"
          description="The requested guarantee reference is outside your institutional scope or does not exist."
          action={
            <Button variant="outline" onClick={() => router.back()}>
              <ArrowLeft className="size-4" />
              Go back
            </Button>
          }
        />
      </Card>
    );
  }

  const listPortal = portal === "admin" ? "admin" : portal;
  const tabs: { id: DetailTab; label: string }[] = [
    { id: "overview", label: "Overview" },
    { id: "activity", label: "Registry history" },
    { id: "documents", label: "Documents" },
    { id: "versions", label: "Version history" },
  ];

  const permittedActions =
    portal === "applicant"
      ? ([
          ["Extension", CalendarPlus],
          ["Amendment", FilePenLine],
          ["Additional guarantee", FilePlus2],
          ["Release", CheckCircle2],
        ] as const)
      : portal === "beneficiary"
        ? ([
            ["Extension", CalendarPlus],
            ["Release", CheckCircle2],
          ] as const)
        : [];

  const linkedDocs = allDocs.filter((d) => d.entityId === guarantee.id || d.id === guarantee.signedDocumentId);

  const timelineEvents: TimelineEvent[] =
    remoteHistory.length > 0
      ? remoteHistory.map((ev, idx) => ({
          id: String(ev.id ?? idx),
          title: String(ev.eventType ?? ev.event_type ?? "Registry Event").replaceAll("_", " "),
          description: String(ev.detail ?? ev.reason ?? "Recorded in NGELP National Registry"),
          date: ev.createdAt
            ? new Date(String(ev.createdAt)).toLocaleString("en-GB")
            : String(ev.created_at ?? "—"),
          actor: String(ev.actorEmail ?? ev.actor_email ?? "NGELP Registry"),
          tone: String(ev.eventType ?? "").includes("REJECT") ? "danger" : "success",
        }))
      : guarantee.timeline;

  const versions =
    remoteVersions.length > 0
      ? remoteVersions.map((v) => ({
          version: Number(v.versionNo ?? v.version_no ?? 1),
          kind: String(v.changeType ?? v.change_type ?? "Original"),
          effectiveDate: v.effectiveDate
            ? String(v.effectiveDate).slice(0, 10)
            : guarantee.issueDate,
          reason: String(v.changeReason ?? v.change_reason ?? "Registered from issuer confirmation"),
          signedBy: guarantee.bank,
          hash: v.documentHash ? String(v.documentHash).slice(0, 16) + "…" : guarantee.documentHash?.slice(0, 16) ?? "sha256",
        }))
      : guarantee.versions;

  return (
    <>
      <button
        type="button"
        onClick={() => router.push("/" + listPortal + "/guarantees")}
        className="mb-4 inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-slate-900"
      >
        <ArrowLeft className="size-3.5" />
        Back to guarantees
      </button>
      <PageHeader
        eyebrow={guarantee.type}
        title={guarantee.reference}
        description={`${guarantee.contractTitle} · Version ${guarantee.version}`}
        actions={
          <>
            <StatusBadge status={guarantee.status} />
            <Button variant="outline" onClick={() => setShowingCertificate(true)}>
              <View className="size-4" />
              View certificate
            </Button>
            {guarantee.signedDocumentId ? (
              <Button
                variant="outline"
                onClick={() =>
                  void downloadDocument(
                    guarantee.signedDocumentId!,
                    `${guarantee.reference}-signed.pdf`,
                  ).catch((err) =>
                    addToast(
                      "Download failed",
                      err instanceof Error ? err.message : "Could not download signed document.",
                      "danger",
                    ),
                  )
                }
              >
                <Download className="size-4" />
                Download signed PDF
              </Button>
            ) : null}
          </>
        }
      />

      <StatusProgress status={guarantee.registryStatus ?? guarantee.status} className="mb-6" />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_330px]">
        <div className="min-w-0">
          <Card className="overflow-hidden">
            <div className="flex overflow-x-auto border-b border-slate-200 px-4">
              {tabs.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={cn(
                    "relative h-12 whitespace-nowrap px-4 text-xs font-semibold transition",
                    tab === item.id
                      ? "text-[#093566]"
                      : "text-slate-500 hover:text-slate-900",
                  )}
                >
                  {item.label}
                  {tab === item.id ? (
                    <span className="absolute inset-x-3 bottom-0 h-0.5 bg-[#093566]" />
                  ) : null}
                </button>
              ))}
            </div>

            {tab === "overview" ? (
              <>
                <CardContent className="border-b border-slate-100 p-5 sm:p-6">
                  <div className="mb-6 flex flex-col gap-4 border-b border-slate-100 pb-5 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-xs font-semibold text-[#093566]">
                        {guarantee.type}
                      </p>
                      <p className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-950">
                        {formatMoney(guarantee.amount)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
                      <ShieldCheck className="size-4 text-emerald-700" />
                      <p className="text-xs font-semibold text-emerald-700">
                        Registry: {guarantee.registryStatus ?? "REGISTERED"}
                      </p>
                    </div>
                  </div>
                  <DetailGrid
                    columns={2}
                    items={[
                      { label: "Applicant", value: guarantee.applicant },
                      { label: "Beneficiary", value: guarantee.beneficiary },
                      { label: "Issuing bank", value: guarantee.bank },
                      { label: "Branch", value: guarantee.branch },
                      { label: "Issue date", value: guarantee.issueDate },
                      { label: "Expiry date", value: guarantee.expiryDate },
                      { label: "Contract / tender reference", value: guarantee.contractReference },
                      { label: "Issuer instrument ref", value: guarantee.bankGuaranteeNumber },
                      { label: "Delivery status", value: guarantee.deliveryStatus ?? "DELIVERED" },
                      {
                        label: "Receipt acknowledged",
                        value: guarantee.receiptAcknowledgedAt
                          ? new Date(guarantee.receiptAcknowledgedAt).toLocaleString("en-GB")
                          : "Pending acknowledgement",
                      },
                      {
                        label: "Beneficiary acceptance",
                        value: guarantee.termsAcceptedAt
                          ? new Date(guarantee.termsAcceptedAt).toLocaleString("en-GB")
                          : "Pending terms acceptance",
                      },
                      { label: "Discharge status", value: guarantee.dischargeStatus ?? "NOT_DISCHARGED" },
                    ]}
                  />
                </CardContent>
                <CardContent className="p-5 sm:p-6">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Registry &amp; Contract Summary
                  </h3>
                  <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
                    <p className="text-xs font-semibold text-slate-800">{guarantee.contractTitle}</p>
                    <p className="mt-1 font-mono text-[11px] text-slate-500">
                      {guarantee.contractReference}
                    </p>
                    <div className="mt-4 grid gap-3 sm:grid-cols-3">
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-slate-400">
                          Registered face value
                        </p>
                        <p className="mt-1 text-xs font-semibold text-slate-700">
                          {formatMoney(guarantee.amount)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-slate-400">
                          Registry version
                        </p>
                        <p className="mt-1 text-xs font-semibold text-slate-700">
                          v{guarantee.version}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-slate-400">
                          Confirmation ref
                        </p>
                        <p className="mt-1 font-mono text-xs font-semibold text-slate-700">
                          {guarantee.issuerConfirmationRef || guarantee.bankGuaranteeNumber}
                        </p>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </>
            ) : null}

            {tab === "activity" ? (
              <CardContent className="p-6">
                {timelineEvents.length > 0 ? (
                  <Timeline events={timelineEvents} />
                ) : (
                  <EmptyState
                    title="No registry events yet"
                    description="Issuance, acknowledgement, acceptance, and amendment events will appear here."
                  />
                )}
              </CardContent>
            ) : null}

            {tab === "documents" ? (
              <div>
                {linkedDocs.length > 0 ? (
                  linkedDocs.map((doc) => (
                    <DocumentCard
                      key={doc.id}
                      document={{
                        id: doc.id,
                        name: doc.originalFilename,
                        category: `${doc.category}${doc.uploadedByName ? ` · ${doc.uploadedByName}` : ""}`,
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
                  ))
                ) : (
                  <EmptyState
                    title="No attached documents"
                    description="Supporting documents uploaded for this guarantee appear here."
                  />
                )}
              </div>
            ) : null}

            {tab === "versions" ? (
              <div className="divide-y divide-slate-100">
                {versions.map((version) => (
                  <div key={version.version} className="flex gap-4 px-5 py-5">
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 font-mono text-xs font-bold text-slate-700">
                      v{version.version}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900">{version.kind}</p>
                        <StatusBadge
                          status={version.version === guarantee.version ? "ACTIVE" : "SUPERSEDED"}
                          label={version.version === guarantee.version ? "Current" : "Superseded"}
                        />
                      </div>
                      <p className="mt-1 text-xs text-slate-500">{version.reason}</p>
                      <p className="mt-2 text-[11px] text-slate-400">
                        Effective {version.effectiveDate} · Issuer {version.signedBy} · Hash {version.hash}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </Card>
        </div>

        <div className="space-y-5">
          <Card className="overflow-hidden">
            <CardContent className="flex flex-col items-center px-5 py-6 text-center">
              <div className="flex size-11 items-center justify-center rounded-full border border-[#093566]/20 bg-[#EEF4FA] text-[#093566]">
                <ShieldCheck className="size-5" />
              </div>
              <h2 className="mt-3 text-sm font-semibold text-slate-900">Digitally verified</h2>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                Registered instrument in the controlled NGELP national registry.
              </p>
              <div className="mt-4">
                <QrMark size={150} />
              </div>
              <p className="mt-3 font-mono text-[11px] text-slate-500">
                {guarantee.verificationReference}
              </p>
              <Link
                href={"/verify/" + encodeURIComponent(guarantee.verificationReference)}
                className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#093566] hover:underline"
              >
                Open public verification
                <ExternalLink className="size-3" />
              </Link>
            </CardContent>
          </Card>

          {portal === "beneficiary" ? (
            <Card>
              <CardHeader title="Beneficiary delivery actions" />
              <CardContent className="space-y-2.5 p-4">
                <Button
                  className="w-full justify-start"
                  disabled={Boolean(guarantee.receiptAcknowledgedAt)}
                  loading={busyAction === "ack-receipt-" + guarantee.id}
                  onClick={() =>
                    void acknowledgeReceipt(
                      guarantee.id,
                      "Delivery receipt acknowledged by beneficiary officer",
                    )
                  }
                >
                  <FileCheck2 className="size-4" />
                  {guarantee.receiptAcknowledgedAt
                    ? "Receipt acknowledged"
                    : "Acknowledge delivery receipt"}
                </Button>
                <Button
                  variant="outline"
                  className="w-full justify-start"
                  disabled={!guarantee.receiptAcknowledgedAt || Boolean(guarantee.termsAcceptedAt)}
                  loading={busyAction === "accept-terms-" + guarantee.id}
                  onClick={() =>
                    void acceptTerms(
                      guarantee.id,
                      "Guarantee instrument terms accepted by beneficiary",
                    )
                  }
                >
                  <CheckCircle2 className="size-4" />
                  {guarantee.termsAcceptedAt
                    ? "Terms accepted"
                    : "Accept guarantee terms"}
                </Button>
              </CardContent>
            </Card>
          ) : null}

          {portal === "bank" &&
          currentUser.roleId === "bank-approver" &&
          guarantee.dischargeStatus !== "DISCHARGED" ? (
            <Card>
              <CardHeader title="Issuer discharge authority" />
              <CardContent className="p-4">
                <Button
                  variant="outline"
                  className="w-full justify-start text-emerald-700 hover:bg-emerald-50"
                  loading={busyAction === "discharge-" + guarantee.id}
                  onClick={() => {
                    setDischargeType("RELEASE");
                    setDischargeRef(`DIS-ISS-${guarantee.reference.slice(-6)}`);
                    setDischargeReason("Contractual obligations fulfilled and release confirmed.");
                    setCollateralReleased(true);
                    setDischargeOpen(true);
                  }}
                >
                  <CheckCircle2 className="size-4" />
                  Record discharge / release
                </Button>
              </CardContent>
            </Card>
          ) : null}

          {permittedActions.length > 0 ? (
            <Card>
              <CardHeader title="Available actions" />
              <CardContent className="space-y-2 p-3">
                {permittedActions.map(([label, Icon]) => (
                  <Button
                    key={label}
                    variant="outline"
                    className="w-full justify-start"
                    onClick={() => setDialog(label)}
                  >
                    <Icon className="size-4 text-slate-500" />
                    Request {label.toLowerCase()}
                  </Button>
                ))}
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader title="Signature &amp; hash integrity" />
            <CardContent className="space-y-3">
              <div className="flex items-center gap-3">
                <Stamp className="size-4 text-[#093566]" />
                <div>
                  <p className="text-xs font-semibold text-slate-800">
                    Issuer confirmation verified
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {guarantee.issuerConfirmationRef || guarantee.bankGuaranteeNumber}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <LockKeyhole className="size-4 text-[#093566]" />
                <div>
                  <p className="text-xs font-semibold text-slate-800">
                    Document digest anchored
                  </p>
                  <p className="font-mono text-[11px] text-slate-500">
                    {guarantee.documentHash
                      ? guarantee.documentHash.slice(0, 20) + "…"
                      : "SHA-256 registry digest"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <QrCode className="size-4 text-[#093566]" />
                <div>
                  <p className="text-xs font-semibold text-slate-800">
                    Public verification active
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Status: {guarantee.registryStatus ?? guarantee.status}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {dialog ? (
        <LifecycleDialog
          guarantee={guarantee}
          kind={dialog}
          open
          onClose={() => setDialog(null)}
        />
      ) : null}

      <DetailDrawer
        open={dischargeOpen}
        onClose={() => setDischargeOpen(false)}
        title="Discharge / release guarantee"
        description={guarantee.reference}
        footer={
          <>
            <Button variant="outline" onClick={() => setDischargeOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={dischargeReason.trim().length < 5 || dischargeRef.trim().length < 3}
              loading={busyAction === "discharge-" + guarantee.id}
              onClick={() =>
                void dischargeGuarantee(guarantee.id, {
                  dischargeType,
                  issuerConfirmationReference: dischargeRef.trim(),
                  reason: dischargeReason.trim(),
                  collateralReleased,
                }).then(() => setDischargeOpen(false))
              }
            >
              Confirm discharge
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Discharge type" required>
            <Select
              value={dischargeType}
              onChange={(e) =>
                setDischargeType(
                  e.target.value as "RELEASE" | "EXPIRY_DISCHARGE" | "FULL_SETTLEMENT",
                )
              }
            >
              <option value="RELEASE">Early Release</option>
              <option value="EXPIRY_DISCHARGE">Expiry Discharge</option>
              <option value="FULL_SETTLEMENT">Full Settlement</option>
            </Select>
          </Field>
          <Field label="Issuer confirmation reference" required>
            <Input
              value={dischargeRef}
              onChange={(e) => setDischargeRef(e.target.value)}
              placeholder="e.g. DIS-ISS-2026-0091"
            />
          </Field>
          <Field label="Discharge reason" required>
            <Textarea
              value={dischargeReason}
              onChange={(e) => setDischargeReason(e.target.value)}
              placeholder="State the authorized discharge basis..."
            />
          </Field>
          <Checkbox
            checked={collateralReleased}
            onChange={setCollateralReleased}
            label="Collateral released"
            description="Mark any reserved applicant collateral as released in the registry."
          />
        </div>
      </DetailDrawer>

      <Modal
        open={showingCertificate}
        onClose={() => setShowingCertificate(false)}
        title="Digital guarantee certificate"
        description={`Registry certificate for ${guarantee.reference} · ${guarantee.type}.`}
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setShowingCertificate(false)}>
              Close
            </Button>
            <Button onClick={() => window.print()}>
              <Download className="size-4" />
              Print / Save PDF
            </Button>
          </>
        }
      >
        <GuaranteeCertificate guarantee={guarantee} />
      </Modal>
    </>
  );
}
