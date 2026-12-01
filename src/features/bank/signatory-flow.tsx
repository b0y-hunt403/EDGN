"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Circle,
  FileCheck2,
  Fingerprint,
  LockKeyhole,
  QrCode,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { StatusProgress } from "@/components/shared/status-progress";
import { PageHeader } from "@/components/shared/page-header";
import { DetailGrid } from "@/components/shared/detail-grid";
import { Field, Input, Select, Textarea } from "@/components/ui/form-controls";
import { useAuth } from "@/store/auth-store";
import { useDemo } from "@/store/demo-store";
import { formatMoney } from "@/lib/utils";
import type { Guarantee } from "@/types";

async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function SignatoryFlow({ applicationId }: { applicationId: string }) {
  const { user } = useAuth();
  const {
    applications,
    guarantees,
    confirmIssuanceAndRegister,
    uploadDocument,
    busyAction,
  } = useDemo();
  const router = useRouter();

  const application = applications.find(
    (item) => item.id === applicationId || item.reference === applicationId,
  );
  const existingGuarantee = guarantees.find(
    (item) =>
      (application && item.contractReference === application.contractReference) ||
      item.reference === applicationId,
  );

  const [issuerInstrumentRef, setIssuerInstrumentRef] = useState(
    `BG-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`,
  );
  const [confirmationId, setConfirmationId] = useState(
    `CONF-${Date.now().toString().slice(-8)}`,
  );
  const [sourceChannel, setSourceChannel] = useState<
    "INTEGRATION_API" | "SANDBOX_ADAPTER" | "AUTHORIZED_MANUAL_EXCEPTION"
  >("AUTHORIZED_MANUAL_EXCEPTION");
  const [signedFile, setSignedFile] = useState<File | null>(null);
  const [digestHex, setDigestHex] = useState<string>("");
  const [reason, setReason] = useState("");
  const [quarantineError, setQuarantineError] = useState<string | null>(null);
  const [registeredGuarantee, setRegisteredGuarantee] = useState<Guarantee | null>(
    existingGuarantee ?? null,
  );

  if (!application) {
    return (
      <Card>
        <CardContent className="p-10 text-center">
          <p className="text-sm font-semibold text-slate-900">Application not found</p>
          <Button variant="outline" className="mt-4" onClick={() => router.back()}>
            Go back
          </Button>
        </CardContent>
      </Card>
    );
  }

  const isRegistered =
    Boolean(registeredGuarantee) ||
    ["REGISTERED", "DELIVERED_TO_BENEFICIARY", "ISSUED"].includes(application.status);

  const handleSignedPdfChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSignedFile(file);
    const buf = await file.arrayBuffer();
    setDigestHex(await sha256Hex(buf));
  };

  const submitConfirmation = async () => {
    setQuarantineError(null);
    let signedDocumentId: string | undefined;
    let finalDigest = digestHex;

    if (signedFile) {
      const uploaded = await uploadDocument(
        signedFile,
        "APPLICATION",
        application.id,
        "Signed Guarantee Instrument",
      );
      signedDocumentId = uploaded.id;
      finalDigest = uploaded.sha256Hash;
    } else if (!finalDigest) {
      const canonical = new TextEncoder().encode(
        `${application.reference}|${issuerInstrumentRef}|${application.amount}|${application.beneficiary}`,
      );
      finalDigest = await sha256Hex(canonical.buffer);
    }

    try {
      const res = await confirmIssuanceAndRegister({
        applicationId: application.id,
        issuerInstrumentRef: issuerInstrumentRef.trim(),
        confirmationId: confirmationId.trim(),
        sourceChannel,
        amount: application.amount,
        currency: application.currency,
        effectiveDate:
          application.effectiveDate && application.effectiveDate !== "—"
            ? application.effectiveDate
            : new Date().toISOString().slice(0, 10),
        expiryDate:
          application.expiryDate && application.expiryDate !== "—"
            ? application.expiryDate
            : new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10),
        signedDocumentId,
        documentDigest: finalDigest,
        signatureEvidence: {
          algorithm: "RSA-SHA256-ISSUER",
          signerIdentity: user?.email || "approver",
          certificateThumbprint: "ISSUER-PKI-TRUST",
          signatureValid: true,
        },
        reason: reason.trim() || "Authoritative issuer confirmation validated for NGELP Registry",
      });
      if (res.guarantee) {
        setRegisteredGuarantee(res.guarantee);
      }
    } catch (err) {
      setQuarantineError(
        err instanceof Error ? err.message : "Confirmation failed registry validation.",
      );
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => router.push("/bank/signatures")}
        className="mb-4 inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-slate-900"
      >
        <ArrowLeft className="size-3.5" />
        Back to issuance confirmation queue
      </button>
      <PageHeader
        eyebrow="Authoritative Issuer Confirmation → National Guarantee Registry"
        title={application.reference}
        actions={
          <StatusBadge
            status={isRegistered ? "REGISTERED" : application.status}
          />
        }
      />

      <StatusProgress
        status={isRegistered ? "DELIVERED_TO_BENEFICIARY" : application.status}
        className="mb-6"
      />

      {quarantineError ? (
        <Card className="mb-6 border-rose-200 bg-rose-50">
          <CardContent className="flex items-start gap-3 p-5">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-rose-700" />
            <div>
              <p className="text-sm font-semibold text-rose-950">
                Confirmation quarantined (REGISTRY_EXCEPTION)
              </p>
              <p className="mt-1 text-xs text-rose-800">{quarantineError}</p>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {isRegistered && registeredGuarantee ? (
        <Card className="mb-6 overflow-hidden border-emerald-200">
          <div className="h-1.5 bg-emerald-600" />
          <CardContent className="flex flex-col gap-5 bg-emerald-50/50 p-6 lg:flex-row lg:items-center">
            <div className="flex size-14 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="size-7" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-emerald-700">
                Issuer confirmation validated · Registered & Delivered
              </p>
              <h2 className="mt-1 text-xl font-semibold text-emerald-950">
                {registeredGuarantee.reference}
              </h2>
              <p className="mt-1 text-xs text-emerald-700">
                Issuer Ref: {registeredGuarantee.bankGuaranteeNumber} · Verification Ref:{" "}
                {registeredGuarantee.verificationReference}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() =>
                  router.push("/verify/" + registeredGuarantee.verificationReference)
                }
              >
                <QrCode className="size-4" />
                Public verification
              </Button>
              <Button onClick={() => router.push("/bank/guarantees/" + registeredGuarantee.id)}>
                Open registry record
                <ArrowRight className="size-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card>
          <CardHeader
            title="Submit Authoritative Issuer Confirmation"
            description="NGELP never issues guarantees on behalf of an issuer. Record the issuing bank's signed instrument reference and cryptographic digest to register in the National Guarantee Registry."
          />
          <CardContent className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Issuer instrument reference" required>
                <Input
                  value={issuerInstrumentRef}
                  disabled={isRegistered}
                  onChange={(e) => setIssuerInstrumentRef(e.target.value)}
                />
              </Field>
              <Field label="Unique confirmation ID (idempotency)" required>
                <Input
                  value={confirmationId}
                  disabled={isRegistered}
                  onChange={(e) => setConfirmationId(e.target.value)}
                />
              </Field>
              <Field label="Confirmation channel" required className="sm:col-span-2">
                <Select
                  value={sourceChannel}
                  disabled={isRegistered}
                  onChange={(e) =>
                    setSourceChannel(
                      e.target.value as
                        | "INTEGRATION_API"
                        | "SANDBOX_ADAPTER"
                        | "AUTHORIZED_MANUAL_EXCEPTION",
                    )
                  }
                >
                  <option value="AUTHORIZED_MANUAL_EXCEPTION">
                    Authorized Manual Exception (Approver / Signatory Portal)
                  </option>
                  <option value="SANDBOX_ADAPTER">Issuer Sandbox Core Adapter</option>
                  <option value="INTEGRATION_API">Authenticated Core Banking API</option>
                </Select>
              </Field>
              <Field
                label="Signed guarantee instrument PDF (optional, computes SHA-256)"
                className="sm:col-span-2"
              >
                <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-xs hover:border-[#093566]">
                  <Upload className="size-4 text-[#093566]" />
                  <span className="font-medium text-slate-700">
                    {signedFile ? `${signedFile.name} (${Math.round(signedFile.size / 1024)} KB)` : "Attach issuer-signed PDF instrument"}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    disabled={isRegistered}
                    onChange={(e) => void handleSignedPdfChange(e)}
                    className="hidden"
                  />
                </label>
              </Field>
              <Field label="Document SHA-256 digest" className="sm:col-span-2">
                <Input
                  value={digestHex || "Auto-computed from canonical instrument payload or uploaded PDF"}
                  disabled
                  className="font-mono text-xs"
                />
              </Field>
              <Field label="Confirmation / exception note" className="sm:col-span-2">
                <Textarea
                  value={reason}
                  disabled={isRegistered}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Optional reference to bank core issuance advice"
                />
              </Field>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Approved application summary" />
            <CardContent>
              <DetailGrid
                items={[
                  { label: "Applicant", value: application.applicant },
                  { label: "Beneficiary", value: application.beneficiary },
                  { label: "Issuer", value: application.bank },
                  { label: "Amount", value: formatMoney(application.amount) },
                  { label: "Effective", value: application.effectiveDate },
                  { label: "Expiry", value: application.expiryDate },
                ]}
              />
            </CardContent>
          </Card>

          <Card className="border-[#07182C]/20">
            <CardHeader title="Registry validation & publication" />
            <CardContent className="space-y-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  <Fingerprint className="size-4 text-[#093566]" />
                  Dual-boundary verification
                </div>
                <ul className="mt-2 space-y-1.5 text-slate-600">
                  <li className="flex items-center gap-2">
                    <Check className="size-3.5 text-emerald-600" />
                    Issuer approval recorded
                  </li>
                  <li className="flex items-center gap-2">
                    <LockKeyhole className="size-3.5 text-[#093566]" />
                    Amount, currency & party match checked
                  </li>
                  <li className="flex items-center gap-2">
                    <FileCheck2 className="size-3.5 text-[#093566]" />
                    Unique national Guarantee ID allocated
                  </li>
                </ul>
              </div>
              {!isRegistered ? (
                <Button
                  className="w-full"
                  size="lg"
                  loading={busyAction === "confirm-issuance-" + application.id}
                  onClick={() => void submitConfirmation()}
                >
                  <ShieldCheck className="size-4" />
                  Confirm issuance & register
                </Button>
              ) : (
                <div className="flex items-center justify-center gap-2 rounded-lg bg-emerald-50 py-3 text-xs font-semibold text-emerald-700">
                  <Circle className="size-2 fill-current" />
                  Registered in National Registry
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
