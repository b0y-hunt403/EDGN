"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleCheckBig,
  FileText,
  Landmark,
  Save,
  Send,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { DetailDrawer } from "@/components/shared/detail-drawer";
import {
  BankStep,
  BeneficiaryStep,
  ContractStep,
  DocumentsStep,
  RequestContextStep,
  ReviewStep,
  TermsStep,
} from "@/features/applicant/wizard-steps";
import { useDemo } from "@/store/demo-store";
import { cn } from "@/lib/utils";
import type { NewGuaranteeDraft } from "@/types";

const steps = [
  { title: "Request context", description: "Product and applicant", icon: ShieldCheck },
  { title: "Beneficiary", description: "Recipient organization", icon: Users },
  { title: "Contract / tender", description: "Underlying obligation", icon: FileText },
  { title: "Guarantee terms", description: "Amount and validity", icon: ShieldCheck },
  { title: "Bank selection", description: "Issuing institution", icon: Landmark },
  { title: "Documents", description: "Supporting evidence", icon: FileText },
  { title: "Review & submit", description: "Final declaration", icon: Send },
];

function createEmptyDraft(orgName: string): NewGuaranteeDraft {
  const today = new Date();
  const eff = today.toISOString().slice(0, 10);
  const exp = new Date(today.getTime() + 180 * 86400000).toISOString().slice(0, 10);
  return {
    type: "Bid Guarantee",
    productCode: "BID_GUARANTEE",
    applicant: orgName,
    beneficiary: "",
    beneficiaryTin: "",
    beneficiaryContact: "",
    contractReference: "",
    contractTitle: "",
    tenderReference: "",
    procurementAuthority: "",
    bidClosingDate: "",
    prescribedForm: "",
    tenderValue: "",
    amount: "",
    currency: "ETB",
    effectiveDate: eff,
    expiryDate: exp,
    purpose: "",
    bankId: "",
    issuerCode: "",
    issuerName: "",
    branch: "Head Office Guarantee Desk",
    documents: [],
    declaration: false,
  };
}

function useGuaranteeWizardState() {
  const {
    banks,
    activeIssuers,
    activeBeneficiaries,
    busyAction,
    currentUser,
    saveDraft,
    submitApplication,
  } = useDemo();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<NewGuaranteeDraft>(() =>
    createEmptyDraft(currentUser.organization),
  );
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submittedReference, setSubmittedReference] = useState<string | null>(null);

  useEffect(() => {
    setDraft((prev) => ({
      ...prev,
      applicant: currentUser.organization || prev.applicant,
      bankId: prev.bankId || activeIssuers[0]?.id || "",
      issuerCode: prev.issuerCode || activeIssuers[0]?.code || "",
      issuerName: prev.issuerName || activeIssuers[0]?.legal_name || "",
      beneficiary: prev.beneficiary || activeBeneficiaries[0]?.legal_name || "",
      beneficiaryTin: prev.beneficiaryTin || activeBeneficiaries[0]?.tin || "",
      beneficiaryContact: prev.beneficiaryContact || activeBeneficiaries[0]?.contact_email || "",
    }));
  }, [activeBeneficiaries, activeIssuers, currentUser.organization]);

  const reset = () => {
    setStep(0);
    setDraft(createEmptyDraft(currentUser.organization));
    setFiles([]);
    setErrors({});
    setSubmittedReference(null);
  };

  const update = <K extends keyof NewGuaranteeDraft>(
    key: K,
    value: NewGuaranteeDraft[K],
  ) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  const validate = (): boolean => {
    const nextErrors: Record<string, string> = {};
    if (step === 0 && !draft.type) nextErrors.type = "Select a guarantee product.";
    if (step === 1) {
      if (!draft.beneficiary.trim()) nextErrors.beneficiary = "Beneficiary organization is required.";
      if (!draft.beneficiaryTin.trim()) nextErrors.beneficiaryTin = "Beneficiary TIN is required.";
      if (!draft.beneficiaryContact.includes("@")) {
        nextErrors.beneficiaryContact = "Enter a valid contact email.";
      }
    }
    if (step === 2) {
      if (!draft.contractReference.trim()) nextErrors.contractReference = "Reference is required.";
      if (!draft.contractTitle.trim()) nextErrors.contractTitle = "Title is required.";
      if (Number(String(draft.tenderValue).replaceAll(",", "")) <= 0) {
        nextErrors.tenderValue = "Enter a valid contract/tender value.";
      }
    }
    if (step === 3) {
      if (Number(String(draft.amount).replaceAll(",", "")) <= 0) {
        nextErrors.amount = "Enter a valid guarantee amount.";
      }
      if (!draft.effectiveDate) nextErrors.effectiveDate = "Effective date is required.";
      if (!draft.expiryDate || draft.expiryDate <= draft.effectiveDate) {
        nextErrors.expiryDate = "Expiry must be after the effective date.";
      }
      if (!draft.purpose.trim()) nextErrors.purpose = "Purpose is required.";
    }
    if (step === 4 && !draft.bankId) nextErrors.bankId = "Select an eligible issuing bank.";
    if (step === 6 && !draft.declaration) {
      nextErrors.declaration = "Confirm the declaration before submitting.";
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const next = () => {
    if (!validate()) return;
    setStep((current) => Math.min(current + 1, steps.length - 1));
  };

  const prev = () => {
    setStep((current) => Math.max(current - 1, 0));
  };

  const handleSaveDraft = async () => {
    const saved = await saveDraft(draft);
    if (saved) {
      update("id", saved.id);
    }
  };

  const submit = async () => {
    if (!validate()) return;
    const application = await submitApplication(draft, files);
    if (application) setSubmittedReference(application.reference);
  };

  const renderStep = () => {
    if (step === 0) return <RequestContextStep draft={draft} update={update} errors={errors} />;
    if (step === 1) return <BeneficiaryStep draft={draft} update={update} errors={errors} />;
    if (step === 2) return <ContractStep draft={draft} update={update} errors={errors} />;
    if (step === 3) return <TermsStep draft={draft} update={update} errors={errors} />;
    if (step === 4) return <BankStep draft={draft} update={update} errors={errors} banks={banks} />;
    if (step === 5) {
      return (
        <DocumentsStep
          draft={draft}
          update={update}
          errors={errors}
          files={files}
          onFilesChange={setFiles}
        />
      );
    }
    return <ReviewStep draft={draft} update={update} errors={errors} />;
  };

  return {
    busyAction,
    handleSaveDraft,
    step,
    setStep,
    draft,
    errors,
    submittedReference,
    reset,
    next,
    prev,
    submit,
    renderStep,
  };
}

export function NewGuaranteeDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const state = useGuaranteeWizardState();

  const handleClose = () => {
    onClose();
    if (state.submittedReference) state.reset();
  };

  return (
    <DetailDrawer
      open={open}
      onClose={handleClose}
      size="xl"
      title={state.submittedReference ? "Request submitted" : "New guarantee request"}
      description={
        state.submittedReference
          ? undefined
          : `Step ${state.step + 1} of ${steps.length} · ${steps[state.step].title}`
      }
      footer={
        state.submittedReference ? (
          <>
            <Button
              variant="outline"
              onClick={() => {
                handleClose();
                router.push("/applicant/guarantees");
              }}
            >
              View portfolio
            </Button>
            <Button
              onClick={() => {
                handleClose();
                router.push("/applicant/applications");
              }}
            >
              Track applications
              <ArrowRight className="size-4" />
            </Button>
          </>
        ) : (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <Button
              variant="outline"
              size="sm"
              loading={state.busyAction === "save-draft"}
              onClick={() => void state.handleSaveDraft()}
            >
              <Save className="size-3.5" />
              Save draft
            </Button>
            <div className="flex items-center gap-2">
              <Button variant="ghost" disabled={state.step === 0} onClick={state.prev}>
                <ArrowLeft className="size-4" />
                Previous
              </Button>
              {state.step === steps.length - 1 ? (
                <Button
                  loading={state.busyAction === "submit-application"}
                  onClick={() => void state.submit()}
                >
                  <Send className="size-4" />
                  Submit request
                </Button>
              ) : (
                <Button onClick={state.next}>
                  Continue
                  <ArrowRight className="size-4" />
                </Button>
              )}
            </div>
          </div>
        )
      }
    >
      {state.submittedReference ? (
        <div className="py-8 text-center">
          <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
            <CircleCheckBig className="size-7" />
          </div>
          <h3 className="mt-4 text-lg font-semibold text-[#101828]">Application submitted</h3>
          <div className="mx-auto mt-5 max-w-sm rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
              Application reference
            </p>
            <p className="mt-1 font-mono text-base font-bold text-[#093566]">
              {state.submittedReference}
            </p>
            <p className="mt-1.5 text-xs text-[#667085]">
              Status: Routed to issuer · Awaiting Maker review
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex items-center gap-1.5">
            {steps.map((item, index) => (
              <button
                key={item.title}
                type="button"
                disabled={index > state.step}
                onClick={() => index < state.step && state.setStep(index)}
                title={item.title}
                className={cn(
                  "h-1.5 flex-1 rounded-full transition",
                  index <= state.step ? "bg-[#093566]" : "bg-[#EAECF0]",
                )}
              />
            ))}
          </div>
          {state.renderStep()}
        </div>
      )}
    </DetailDrawer>
  );
}

export function NewGuaranteeWizard() {
  const router = useRouter();
  const state = useGuaranteeWizardState();

  if (state.submittedReference) {
    return (
      <div className="mx-auto max-w-2xl py-10">
        <Card className="overflow-hidden">
          <div className="h-1.5 bg-[#093566]" />
          <CardContent className="px-6 py-10 text-center sm:px-12">
            <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
              <CircleCheckBig className="size-8" />
            </div>
            <h1 className="mt-4 text-2xl font-semibold tracking-tight text-slate-950">
              Application submitted
            </h1>
            <div className="mx-auto mt-6 max-w-sm rounded-lg border border-slate-200 bg-slate-50 p-4">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Application reference
              </p>
              <p className="mt-1.5 font-mono text-base font-bold text-[#051933]">
                {state.submittedReference}
              </p>
              <p className="mt-2 text-xs text-slate-500">
                Status: Pending Maker review at selected issuer
              </p>
            </div>
            <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
              <Button variant="outline" onClick={() => router.push("/applicant/guarantees")}>
                View portfolio
              </Button>
              <Button onClick={() => router.push("/applicant/applications")}>
                Track applications
                <ArrowRight className="size-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title="New guarantee application"
        actions={
          <Button
            variant="outline"
            loading={state.busyAction === "save-draft"}
            onClick={() => void state.handleSaveDraft()}
          >
            <Save className="size-4" />
            Save draft
          </Button>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[260px_minmax(0,1fr)]">
        <Card className="h-fit p-3">
          <ol className="grid grid-cols-2 gap-1 sm:grid-cols-4 xl:grid-cols-1">
            {steps.map((item, index) => {
              const Icon = item.icon;
              const active = index === state.step;
              const complete = index < state.step;
              return (
                <li key={item.title}>
                  <button
                    type="button"
                    disabled={index > state.step}
                    onClick={() => index < state.step && state.setStep(index)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left transition",
                      active ? "bg-[#EEF4FA]" : complete ? "hover:bg-slate-50" : "opacity-55",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-8 shrink-0 items-center justify-center rounded-lg border text-xs font-bold",
                        complete
                          ? "border-[#093566] bg-[#093566] text-white"
                          : active
                            ? "border-[#093566] bg-white text-[#093566]"
                            : "border-slate-200 bg-slate-50 text-slate-400",
                      )}
                    >
                      {complete ? <Check className="size-4" /> : <Icon className="size-4" />}
                    </span>
                    <span className="hidden min-w-0 sm:block xl:block">
                      <span className="block truncate text-xs font-semibold text-slate-800">
                        {item.title}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader
            title={steps[state.step].title}
            description={`Step ${state.step + 1} of ${steps.length}`}
          />
          <CardContent className="p-5 sm:p-7">{state.renderStep()}</CardContent>
          <div className="flex flex-col-reverse gap-3 border-t border-slate-200 bg-slate-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <Button variant="ghost" disabled={state.step === 0} onClick={state.prev}>
              <ArrowLeft className="size-4" />
              Previous
            </Button>
            <div className="flex items-center gap-2">
              {state.step === steps.length - 1 ? (
                <Button
                  loading={state.busyAction === "submit-application"}
                  onClick={() => void state.submit()}
                >
                  <Send className="size-4" />
                  Submit request
                </Button>
              ) : (
                <Button
                  onClick={() => {
                    state.next();
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  Continue
                  <ArrowRight className="size-4" />
                </Button>
              )}
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}
