"use client";

import { useEffect, useState } from "react";
import {
  FileCheck2,
  Trash2,
  Upload,
} from "lucide-react";
import {
  Field,
  Input,
  Select,
  Textarea,
  Checkbox,
  type SelectOption,
} from "@/components/ui/form-controls";
import { StatusBadge } from "@/components/ui/status-badge";
import { ApiClient } from "@/lib/api-client";
import { config } from "@/config/runtime";
import { currentAccessToken } from "@/services/auth.service";
import { useAuth } from "@/store/auth-store";
import { useDemo } from "@/store/demo-store";
import type { Bank, NewGuaranteeDraft } from "@/types";

interface StepProps {
  draft: NewGuaranteeDraft;
  update: <K extends keyof NewGuaranteeDraft>(
    key: K,
    value: NewGuaranteeDraft[K],
  ) => void;
  errors: Record<string, string>;
}

const FALLBACK_GUARANTEE_OPTIONS: SelectOption[] = [
  { value: "Bid Guarantee", label: "Bid Guarantee" },
  { value: "Performance Guarantee", label: "Performance Guarantee" },
  { value: "Advance Payment Guarantee", label: "Advance Payment Guarantee" },
  { value: "Retention Guarantee", label: "Retention Guarantee" },
  { value: "Payment Guarantee", label: "Payment Guarantee" },
  { value: "Customs Duty Guarantee", label: "Customs Duty Guarantee" },
];

export function RequestContextStep({ draft, update, errors }: StepProps) {
  const { user } = useAuth();
  const { currentUser, products } = useDemo();

  const options: SelectOption[] = products.length
    ? products.map((p) => ({
        value: p.name,
        label: p.name,
      }))
    : FALLBACK_GUARANTEE_OPTIONS;

  const repName = user?.name || currentUser.name;
  const repTitle = user?.title || currentUser.title || "Authorized Representative";
  const orgName = user?.organization || currentUser.organization || draft.applicant;

  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Field label="Guarantee product" required error={errors.type} className="sm:col-span-2">
        <Select
          aria-label="Guarantee type"
          value={draft.type}
          options={options}
          placeholder="Select guarantee product"
          onChange={(event) => {
            const name = event.target.value;
            const match = products.find((p) => p.name === name);
            update("type", name);
            if (match) update("productCode", match.code);
          }}
        />
      </Field>
      <Field label="Applicant organization" required>
        <Input value={orgName} disabled />
      </Field>
      <Field label="Authorized representative" hint={`Submitting as ${repTitle}`}>
        <Input value={repName} disabled />
      </Field>
    </div>
  );
}

export function BeneficiaryStep({ draft, update, errors }: StepProps) {
  const { activeBeneficiaries } = useDemo();
  const matched = activeBeneficiaries.find(
    (b) => b.legal_name.toLowerCase() === draft.beneficiary.toLowerCase(),
  );

  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Field
        label="Registered beneficiary directory"
        className="sm:col-span-2"
        hint="Select an active beneficiary institution or enter details manually below."
      >
        <Select
          value={matched ? matched.legal_name : ""}
          onChange={(event) => {
            const name = event.target.value;
            const found = activeBeneficiaries.find((b) => b.legal_name === name);
            if (found) {
              update("beneficiary", found.legal_name);
              if (found.tin) update("beneficiaryTin", found.tin);
              if (found.contact_email) update("beneficiaryContact", found.contact_email);
            }
          }}
        >
          <option value="">-- Select from active NGELP beneficiaries --</option>
          {activeBeneficiaries.map((b) => (
            <option key={b.id} value={b.legal_name}>
              {b.legal_name} ({b.code})
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Beneficiary legal name" required error={errors.beneficiary} className="sm:col-span-2">
        <Input
          value={draft.beneficiary}
          placeholder="e.g. Demo Procurement Authority"
          onChange={(event) => update("beneficiary", event.target.value)}
        />
      </Field>
      <Field label="Beneficiary TIN" required error={errors.beneficiaryTin}>
        <Input
          value={draft.beneficiaryTin}
          placeholder="Tax identification number"
          onChange={(event) => update("beneficiaryTin", event.target.value)}
        />
      </Field>
      <Field label="Authorized contact email" required error={errors.beneficiaryContact}>
        <Input
          type="email"
          value={draft.beneficiaryContact}
          placeholder="tenders@beneficiary.et"
          onChange={(event) => update("beneficiaryContact", event.target.value)}
        />
      </Field>
    </div>
  );
}

export function ContractStep({ draft, update, errors }: StepProps) {
  const isBid = draft.type.toLowerCase().includes("bid");
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Field
        label={isBid ? "Tender / Invitation to Bid reference" : "Contract / tender reference"}
        required
        error={errors.contractReference}
      >
        <Input
          value={draft.contractReference}
          placeholder="e.g. DPA/NCB/2026/041"
          onChange={(event) => {
            update("contractReference", event.target.value);
            update("tenderReference", event.target.value);
          }}
        />
      </Field>
      <Field label="Estimated tender / contract value" required error={errors.tenderValue}>
        <div className="flex">
          <span className="flex h-10 items-center rounded-l-lg border border-r-0 border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-500">
            ETB
          </span>
          <Input
            inputMode="decimal"
            value={draft.tenderValue}
            onChange={(event) => update("tenderValue", event.target.value)}
            className="rounded-l-none"
          />
        </div>
      </Field>
      <Field label="Tender / contract title" required error={errors.contractTitle} className="sm:col-span-2">
        <Input
          value={draft.contractTitle}
          placeholder="Describe the procurement package or contract"
          onChange={(event) => update("contractTitle", event.target.value)}
        />
      </Field>
      <Field label="Procurement authority / e-GP reference">
        <Input
          value={draft.procurementAuthority ?? ""}
          placeholder="e.g. Federal Public Procurement & Property Authority"
          onChange={(event) => update("procurementAuthority", event.target.value)}
        />
      </Field>
      <Field label="Bid closing date">
        <Input
          type="date"
          value={draft.bidClosingDate ?? ""}
          onChange={(event) => update("bidClosingDate", event.target.value)}
        />
      </Field>
      <Field label="Prescribed guarantee form / wording" className="sm:col-span-2">
        <Input
          value={draft.prescribedForm ?? ""}
          placeholder="e.g. Standard Bidding Document (SBD) Form BG-1"
          onChange={(event) => update("prescribedForm", event.target.value)}
        />
      </Field>
    </div>
  );
}

export function TermsStep({ draft, update, errors }: StepProps) {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Field label="Guarantee amount" required error={errors.amount}>
        <div className="flex">
          <span className="flex h-10 items-center rounded-l-lg border border-r-0 border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-500">
            ETB
          </span>
          <Input
            inputMode="decimal"
            value={draft.amount}
            onChange={(event) => update("amount", event.target.value)}
            className="rounded-l-none"
          />
        </div>
      </Field>
      <Field label="Currency">
        <Select value={draft.currency} disabled>
          <option>ETB</option>
        </Select>
      </Field>
      <Field label="Requested effective date" required error={errors.effectiveDate}>
        <Input
          type="date"
          value={draft.effectiveDate}
          onChange={(event) => update("effectiveDate", event.target.value)}
        />
      </Field>
      <Field label="Requested expiry date" required error={errors.expiryDate}>
        <Input
          type="date"
          value={draft.expiryDate}
          onChange={(event) => update("expiryDate", event.target.value)}
        />
      </Field>
      <Field label="Guarantee purpose" required error={errors.purpose} className="sm:col-span-2">
        <Textarea
          value={draft.purpose}
          onChange={(event) => update("purpose", event.target.value)}
        />
      </Field>
    </div>
  );
}

export function BankStep({
  draft,
  update,
  errors,
}: StepProps & { banks: Bank[] }) {
  const { activeIssuers } = useDemo();
  const [branches, setBranches] = useState<Array<{ id: string; code: string; name: string }>>([]);

  useEffect(() => {
    if (!draft.bankId) return;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(draft.bankId);
    if (!isUuid) return;
    const client = new ApiClient({
      baseUrl: config.apiBaseUrl,
      getToken: currentAccessToken,
    });
    client
      .get<{ content: Array<{ id: string; code: string; name: string }> }>(
        `/api/v1/institutions/${encodeURIComponent(draft.bankId)}/branches`,
      )
      .then((res) => {
        if (Array.isArray(res.content)) {
          setBranches(res.content);
          if (res.content[0] && !draft.branch) {
            update("branch", res.content[0].name);
          }
        }
      })
      .catch(() => setBranches([]));
  }, [draft.bankId, draft.branch, update]);

  const selectedBankValue =
    activeIssuers.find((b) => b.id === draft.bankId || b.code === draft.issuerCode)?.id ??
    draft.bankId;

  return (
    <div>
      <Field label="Select eligible issuing bank" required error={errors.bankId}>
        <Select
          value={selectedBankValue}
          onChange={(event) => {
            const selectedId = event.target.value;
            const bank = activeIssuers.find((item) => item.id === selectedId);
            update("bankId", selectedId);
            update("issuerCode", bank?.code ?? "");
            update("issuerName", bank?.legal_name ?? "");
          }}
        >
          <option value="">-- Select eligible issuing bank --</option>
          {activeIssuers.map((bank) => (
            <option key={bank.id} value={bank.id}>
              {bank.legal_name} ({bank.code}{bank.city ? ` · ${bank.city}` : ""})
            </option>
          ))}
        </Select>
      </Field>
      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        <Field label="Preferred issuer branch / desk" required>
          {branches.length > 0 ? (
            <Select
              value={draft.branch}
              onChange={(event) => update("branch", event.target.value)}
            >
              {branches.map((b) => (
                <option key={b.id} value={b.name}>
                  {b.name} ({b.code})
                </option>
              ))}
            </Select>
          ) : (
            <Input
              value={draft.branch}
              placeholder="Head Office Guarantee Desk"
              onChange={(event) => update("branch", event.target.value)}
            />
          )}
        </Field>
        <Field label="Routing mode">
          <Input value="Direct NGELP Institutional Inbox" disabled />
        </Field>
      </div>
    </div>
  );
}

export function DocumentsStep({
  draft,
  update,
  errors,
  files,
  onFilesChange,
}: StepProps & { files: File[]; onFilesChange: (next: File[]) => void }) {
  const handleFileAdd = (event: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(event.target.files ?? []);
    if (!picked.length) return;
    const merged = [...files, ...picked];
    onFilesChange(merged);
    update(
      "documents",
      merged.map((f) => f.name),
    );
    event.target.value = "";
  };

  const removeFile = (index: number) => {
    const next = files.filter((_, i) => i !== index);
    onFilesChange(next);
    update(
      "documents",
      next.map((f) => f.name),
    );
  };

  return (
    <div className="space-y-4">
      <Field
        label="Upload supporting documents (PDF, PNG, JPEG — max 15 MB each)"
        error={errors.documents}
        hint="Uploaded files are SHA-256 hashed and stored securely on the NGELP API upon submission."
      >
        <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-6 py-8 text-center transition hover:border-[#093566] hover:bg-[#EEF4FA]/40">
          <Upload className="size-6 text-[#093566]" />
          <p className="mt-2 text-xs font-semibold text-slate-800">
            Click to select supporting documents
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Invitation to Bid / Contract Agreement, Trade License, Board Authorization
          </p>
          <input
            type="file"
            multiple
            accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
            onChange={handleFileAdd}
            className="hidden"
          />
        </label>
      </Field>

      {files.length > 0 ? (
        <div className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200">
          {files.map((file, idx) => (
            <div key={`${file.name}-${idx}`} className="flex items-center gap-3 px-4 py-3">
              <div className="flex size-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                <FileCheck2 className="size-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-slate-800">{file.name}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {(file.size / 1024).toFixed(1)} KB · {file.type || "application/octet-stream"}
                </p>
              </div>
              <StatusBadge status="READY" label="Attached" />
              <button
                type="button"
                className="flex size-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                onClick={() => removeFile(idx)}
                aria-label={`Remove ${file.name}`}
              >
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function ReviewStep({ draft, update, errors }: StepProps) {
  const fields: Array<{ label: string; value: string; full?: boolean }> = [
    { label: "Guarantee product", value: draft.type || "—" },
    { label: "Applicant organization", value: draft.applicant || "—" },
    { label: "Beneficiary organization", value: draft.beneficiary || "—" },
    { label: "Beneficiary TIN", value: draft.beneficiaryTin || "—" },
    { label: "Beneficiary contact email", value: draft.beneficiaryContact || "—" },
    { label: "Contract / tender reference", value: draft.contractReference || "—" },
    { label: "Tender / contract title", value: draft.contractTitle || "—", full: true },
    {
      label: "Estimated tender / contract value",
      value: draft.tenderValue ? `${draft.currency || "ETB"} ${draft.tenderValue}` : "—",
    },
    { label: "Procurement authority", value: draft.procurementAuthority || "—" },
    { label: "Bid closing date", value: draft.bidClosingDate || "—" },
    { label: "Prescribed guarantee form", value: draft.prescribedForm || "—" },
    {
      label: "Issuing bank",
      value: draft.issuerName
        ? `${draft.issuerName}${draft.issuerCode ? ` (${draft.issuerCode})` : ""}`
        : draft.bankId || "—",
    },
    { label: "Issuer branch / desk", value: draft.branch || "—" },
    {
      label: "Guarantee amount",
      value: draft.amount ? `${draft.currency || "ETB"} ${draft.amount}` : "—",
    },
    { label: "Currency", value: draft.currency || "ETB" },
    { label: "Effective date", value: draft.effectiveDate || "—" },
    { label: "Expiry date", value: draft.expiryDate || "—" },
    { label: "Guarantee purpose", value: draft.purpose || "—", full: true },
    {
      label: "Supporting documents",
      value:
        draft.documents.length > 0
          ? `${draft.documents.length} file(s): ${draft.documents.join(", ")}`
          : "None attached",
      full: true,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-3.5">
          <p className="text-sm font-semibold text-slate-900">Guarantee Request Summary</p>
        </div>
        <dl className="grid gap-4 p-5 sm:grid-cols-2">
          {fields.map((item) => (
            <div key={item.label} className={item.full ? "sm:col-span-2" : undefined}>
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                {item.label}
              </dt>
              <dd className="mt-1 break-words text-xs font-semibold text-slate-900">
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
        <Checkbox
          checked={draft.declaration}
          onChange={(value) => update("declaration", value)}
          label="I confirm this guarantee application is complete and authorized for submission to the selected issuing institution"
        />
        {errors.declaration ? (
          <p className="mt-2 text-xs text-rose-600">{errors.declaration}</p>
        ) : null}
      </div>
    </div>
  );
}
