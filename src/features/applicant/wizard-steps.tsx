"use client";

import { useEffect, useState } from "react";
import {
  Building2,
  Check,
  FileCheck2,
  Landmark,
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
import { formatMoney } from "@/lib/utils";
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
  { value: "Bid Guarantee", label: "Bid Guarantee", description: "Secures tender / bid participation" },
  { value: "Performance Guarantee", label: "Performance Guarantee", description: "Secures contract execution and delivery" },
  { value: "Advance Payment Guarantee", label: "Advance Payment Guarantee", description: "Protects mobilization or advance funds" },
  { value: "Retention Guarantee", label: "Retention Guarantee", description: "Replaces cash retention during defects liability" },
  { value: "Payment Guarantee", label: "Payment Guarantee", description: "Assures scheduled payment obligations" },
  { value: "Customs Duty Guarantee", label: "Customs Duty Guarantee", description: "Secures customs duties or temporary imports" },
];

export function RequestContextStep({ draft, update, errors }: StepProps) {
  const { user } = useAuth();
  const { currentUser, products } = useDemo();

  const options: SelectOption[] = products.length
    ? products.map((p) => ({
        value: p.name,
        label: p.name,
        description: p.description || `${p.category} · ${p.code}`,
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
      <div className="sm:col-span-2 rounded-lg border border-[#C7D9EC] bg-[#EEF4FA] p-4">
        <div className="flex items-start gap-3">
          <Building2 className="mt-0.5 size-4 shrink-0 text-[#093566]" />
          <div>
            <p className="text-xs font-semibold text-[#062447]">
              Authenticated institutional profile
            </p>
            <p className="mt-1 text-xs leading-5 text-[#093566]">
              {orgName} · {user?.email || currentUser.email} · Verified active session
            </p>
          </div>
        </div>
      </div>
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
      {matched ? (
        <div className="sm:col-span-2 rounded-lg border border-emerald-200 bg-emerald-50/60 p-4">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-lg bg-white text-emerald-700 shadow-sm">
              <Check className="size-4" />
            </div>
            <div>
              <p className="text-xs font-semibold text-emerald-900">
                Verified beneficiary institution ({matched.code})
              </p>
              <p className="mt-1 text-xs text-emerald-700">
                {matched.city || "Addis Ababa"}, {matched.region || "Ethiopia"} · Registered for digital delivery
              </p>
            </div>
          </div>
        </div>
      ) : null}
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
  const tenderValue = Number(String(draft.tenderValue).replaceAll(",", "")) || 0;
  const amountVal = Number(String(draft.amount).replaceAll(",", "")) || 0;
  const pct = tenderValue > 0 ? ((amountVal / tenderValue) * 100).toFixed(1) : "—";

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
      <div className="sm:col-span-2 rounded-lg border border-[#093566]/20 bg-[#EEF4FA] p-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-slate-900">
              Guarantee coverage ratio
            </p>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              Requested guarantee represents {pct}% of stated contract/tender value.
            </p>
          </div>
          <span className="whitespace-nowrap font-mono text-xs font-bold text-[#093566]">
            {formatMoney(amountVal)}
          </span>
        </div>
      </div>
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

  return (
    <div>
      <Field label="Select eligible issuing bank" required error={errors.bankId}>
        <div className="grid gap-3 sm:grid-cols-2">
          {activeIssuers.map((bank) => {
            const selected = draft.bankId === bank.id || draft.issuerCode === bank.code;
            return (
              <button
                type="button"
                key={bank.id}
                onClick={() => {
                  update("bankId", bank.id);
                  update("issuerCode", bank.code);
                  update("issuerName", bank.legal_name);
                }}
                className={
                  "flex items-center gap-3 rounded-lg border p-4 text-left transition " +
                  (selected
                    ? "border-[#093566] bg-[#EEF4FA] ring-1 ring-[#093566]/20"
                    : "border-slate-200 hover:border-slate-300 hover:bg-slate-50")
                }
              >
                <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[#093566] text-xs font-bold text-white">
                  {bank.code.slice(0, 4).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-slate-900">
                    {bank.legal_name}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {bank.code} · {bank.city || "Addis Ababa"}
                  </p>
                </div>
                {selected ? <Check className="size-4 text-[#093566]" /> : null}
              </button>
            );
          })}
        </div>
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
      <div className="mt-5 rounded-lg border border-[#C7D9EC] bg-[#EEF4FA] p-4">
        <div className="flex gap-3">
          <Landmark className="mt-0.5 size-4 shrink-0 text-[#093566]" />
          <div>
            <p className="text-xs font-semibold text-[#062447]">
              Issuing bank retains underwriting & issuance authority
            </p>
            <p className="mt-1 text-xs leading-5 text-[#093566]">
              NGELP routes this application to the selected issuer for Maker, Checker, Approver, and authoritative Core Issuance confirmation.
            </p>
          </div>
        </div>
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
      ) : (
        <p className="text-xs text-slate-500">
          No files attached yet. You may attach supporting PDF/image evidence now or upload additional documents after submission.
        </p>
      )}
    </div>
  );
}

export function ReviewStep({ draft, update, errors }: StepProps) {
  const sections = [
    {
      title: "Product & Applicant",
      items: [
        ["Guarantee type", draft.type],
        ["Applicant", draft.applicant],
      ],
    },
    {
      title: "Beneficiary",
      items: [
        ["Organization", draft.beneficiary],
        ["TIN", draft.beneficiaryTin || "—"],
      ],
    },
    {
      title: "Contract / Tender",
      items: [
        ["Reference", draft.contractReference],
        ["Title", draft.contractTitle],
        ["Value", "ETB " + draft.tenderValue],
      ],
    },
    {
      title: "Guarantee & Issuer",
      items: [
        ["Issuer", draft.issuerName || draft.bankId],
        ["Amount", "ETB " + draft.amount],
        ["Validity", `${draft.effectiveDate} to ${draft.expiryDate}`],
        ["Attachments", `${draft.documents.length} file(s)`],
      ],
    },
  ];
  return (
    <div>
      <div className="grid gap-4 sm:grid-cols-2">
        {sections.map((section) => (
          <div key={section.title} className="rounded-lg border border-slate-200 p-4">
            <p className="text-xs font-semibold text-slate-900">{section.title}</p>
            <dl className="mt-3 space-y-2.5">
              {section.items.map(([label, value]) => (
                <div key={label} className="flex items-start justify-between gap-4">
                  <dt className="text-xs text-slate-500">{label}</dt>
                  <dd className="max-w-[65%] text-right text-xs font-semibold text-slate-800">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
      <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4">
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
