"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  FileCheck2,
  Landmark,
  LoaderCircle,
  ShieldCheck,
} from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";
import { Select } from "@/components/ui/form-controls";
import { useAuth } from "@/store/auth-store";
import { cn } from "@/lib/utils";

type AccountType = "applicant" | "beneficiary" | "bank";
type Step = 1 | 2 | 3 | 4;

const ACCOUNT_CATEGORIES: {
  value: AccountType;
  label: string;
  description: string;
  icon: typeof Building2;
}[] = [
  {
    value: "applicant",
    label: "Applicant organization",
    description: "Request and manage guarantees from NGELP-registered issuers.",
    icon: Building2,
  },
  {
    value: "beneficiary",
    label: "Beneficiary organization",
    description: "Receive, verify and claim guarantees issued through NGELP.",
    icon: FileCheck2,
  },
  {
    value: "bank",
    label: "Issuer institution",
    description: "Process, approve and issue guarantees on the NGELP platform.",
    icon: Landmark,
  },
];

const STEP_META: Record<Step, { title: string; subtitle: string }> = {
  1: {
    title: "Select Account Type",
    subtitle: "Choose the type of organization you represent.",
  },
  2: {
    title: "Account Information",
    subtitle: "Provide authorized representative details and sign-in credentials.",
  },
  3: {
    title: "Organization Details",
    subtitle: "Enter your legal registration and institutional address information.",
  },
  4: {
    title: "Verification & Consent",
    subtitle: "Review your onboarding details and confirm authorization.",
  },
};

const DIAL_CODES = [
  { code: "+251", label: "ET +251" },
  { code: "+254", label: "KE +254" },
  { code: "+234", label: "NG +234" },
] as const;

const COUNTRIES = ["Ethiopia", "Kenya", "Nigeria", "South Africa", "Ghana"];
const REGIONS: Record<string, string[]> = {
  Ethiopia: [
    "Addis Ababa",
    "Amhara",
    "Oromia",
    "Sidama",
    "Tigray",
    "Somali",
    "Central Ethiopia",
    "South Ethiopia",
  ],
  Kenya: ["Nairobi", "Mombasa", "Kisumu"],
  Nigeria: ["Lagos", "Abuja", "Kano"],
  "South Africa": ["Gauteng", "Western Cape", "KwaZulu-Natal"],
  Ghana: ["Accra", "Kumasi", "Tamale"],
};

function inputClass(hasError: boolean, extra?: string) {
  return cn(
    "h-11 w-full rounded-lg border bg-white px-3.5 text-sm text-[#1E293B] outline-none transition placeholder:text-[#94A3B8]",
    hasError
      ? "border-[#DC2626] focus:border-[#DC2626] focus:ring-3 focus:ring-[#DC2626]/10"
      : "border-[#CBD5E1] hover:border-[#94A3B8] focus:border-[#093566] focus:ring-3 focus:ring-[#093566]/10",
    extra,
  );
}

export function SignupPage() {
  const { register } = useAuth();
  const [step, setStep] = useState<Step>(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [successData, setSuccessData] = useState<{
    reference: string;
    message: string;
  } | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [accountType, setAccountType] = useState<AccountType>("applicant");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [position, setPosition] = useState("Authorized Representative");
  const [email, setEmail] = useState("");
  const [countryDial, setCountryDial] = useState("+251");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [orgName, setOrgName] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [tin, setTin] = useState("");
  const [country, setCountry] = useState("Ethiopia");
  const [region, setRegion] = useState("Addis Ababa");
  const [city, setCity] = useState("Addis Ababa");
  const [address, setAddress] = useState("");
  const [agreed, setAgreed] = useState(false);

  const [errors, setErrors] = useState<Record<string, string>>({});

  const availableRegions = REGIONS[country] ?? [];
  const selectedCategory = ACCOUNT_CATEGORIES.find((c) => c.value === accountType)!;

  function clearFieldError(key: string) {
    if (errors[key]) {
      setErrors((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
    }
  }

  function validateStep2(): boolean {
    const e: Record<string, string> = {};
    if (!firstName.trim()) e.firstName = "First name is required.";
    if (!lastName.trim()) e.lastName = "Last name is required.";
    if (!email.trim()) e.email = "Email address is required.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      e.email = "Enter a valid email address.";
    }
    if (!phone.trim() || phone.replace(/\D/g, "").length < 9) {
      e.phone = "Enter a valid phone number.";
    }
    if (!password) e.password = "Password is required.";
    else if (password.length < 8) e.password = "Password must be at least 8 characters.";
    if (password !== confirmPassword) e.confirmPassword = "Passwords do not match.";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function validateStep3(): boolean {
    const e: Record<string, string> = {};
    if (!orgName.trim()) e.orgName = "Organization or institution name is required.";
    if (!registrationNumber.trim()) e.registrationNumber = "Registration number is required.";
    if (!tin.trim()) e.tin = "Tax ID (TIN) is required.";
    if (!city.trim()) e.city = "City is required.";
    if (!address.trim()) e.address = "Business address is required.";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function handleNext() {
    setApiError(null);
    if (step === 1) {
      setStep(2);
      return;
    }
    if (step === 2 && validateStep2()) {
      setStep(3);
      return;
    }
    if (step === 3 && validateStep3()) {
      setStep(4);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setApiError(null);
    if (!agreed) {
      setErrors({ agreed: "You must accept the terms and privacy policy to continue." });
      return;
    }
    setErrors({});
    setIsSubmitting(true);

    const normalizedPhone = `${countryDial}${phone.replace(/\D/g, "").replace(/^0+/, "")}`;
    const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();

    try {
      const result = await register({
        accountType,
        organization: {
          name: orgName.trim(),
          type: accountType,
          registrationNumber: registrationNumber.trim(),
          tin: tin.trim(),
          country,
          region,
          city: city.trim(),
          address: address.trim(),
        },
        administrator: {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          fullName,
          position: position.trim() || "Authorized Representative",
          email: email.trim(),
          phone: normalizedPhone,
          password,
        },
      });
      setSuccessData(result);
    } catch (cause) {
      setApiError(
        cause instanceof Error ? cause.message : "Registration could not be completed.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  if (successData) {
    return (
      <AuthShell maxWidth="max-w-[1160px]">
        <div className="space-y-7">
          <div className="text-center">
            <h1 className="text-[30px] font-bold tracking-[0.14em] text-[#0F172A] uppercase sm:text-[32px]">
              REGISTRATION RECEIVED
            </h1>
            <div className="mx-auto mt-2.5 h-[3px] w-12 rounded-full bg-[#093566]" />
          </div>
          <div className="bg-white p-8 text-center shadow-[0_20px_50px_-24px_rgba(15,23,42,0.18)] sm:px-14 sm:py-12">
            <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-[#E7F5EC] text-[#15803D]">
              <CheckCircle2 className="size-7" />
            </div>
            <h2 className="mt-5 text-2xl font-bold text-[#0F172A]">
              Registration Submitted
            </h2>
            <p className="mx-auto mt-2.5 max-w-2xl text-sm leading-6 text-[#64748B]">
              {successData.message}
            </p>
            <div className="mx-auto mt-6 max-w-md bg-[#F8FAFC] p-4">
              <p className="text-[11px] font-semibold tracking-wider text-[#64748B] uppercase">
                Onboarding Reference
              </p>
              <p className="mt-1 font-mono text-lg font-bold text-[#093566]">
                {successData.reference}
              </p>
            </div>
            <div className="mx-auto mt-6 max-w-lg space-y-2.5 text-left text-xs text-[#64748B]">
              <div className="flex items-center gap-3 border border-[#E2E8F0] px-3.5 py-2.5">
                <span className="flex size-5 items-center justify-center rounded-full bg-[#093566] text-[10px] font-bold text-white">
                  1
                </span>
                <span className="font-medium text-[#1E293B]">Application recorded</span>
                <span className="ml-auto font-semibold text-[#15803D]">Complete</span>
              </div>
              <div className="flex items-center gap-3 border border-[#E2E8F0] px-3.5 py-2.5">
                <span className="flex size-5 items-center justify-center rounded-full bg-[#FEF3E2] text-[10px] font-bold text-[#D97706]">
                  2
                </span>
                <span>Institutional verification &amp; role approval</span>
                <span className="ml-auto font-semibold text-[#D97706]">Pending</span>
              </div>
              <div className="flex items-center gap-3 border border-[#E2E8F0] px-3.5 py-2.5">
                <span className="flex size-5 items-center justify-center rounded-full bg-[#F1F5F9] text-[10px] font-bold text-[#64748B]">
                  3
                </span>
                <span>Account activation &amp; sign-in access</span>
                <span className="ml-auto text-[#94A3B8]">Awaiting</span>
              </div>
            </div>
            <Link
              href="/login"
              className="mt-7 inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#093566] px-10 text-sm font-semibold text-white transition hover:bg-[#062447]"
            >
              Return to Sign In
              <ArrowRight className="size-4" />
            </Link>
          </div>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell maxWidth="max-w-[1160px]">
      <div className="space-y-7">
        <div className="text-center">
          <h1 className="text-[30px] font-bold tracking-[0.14em] text-[#0F172A] uppercase sm:text-[32px]">
            CREATE ACCOUNT
          </h1>
          <div className="mx-auto mt-2.5 h-[3px] w-12 rounded-full bg-[#093566]" />
        </div>

        <div className="bg-white p-8 shadow-[0_20px_50px_-24px_rgba(15,23,42,0.18)] sm:px-12 sm:py-12 lg:px-14">
          {/* Brand Logo */}
          <div className="flex justify-center">
            <img
              src="/ngelp-logo.png"
              alt="NGELP"
              className="h-9 w-auto object-contain"
            />
          </div>

        {/* 4-Step Indicator */}
        <div className="mt-5 flex items-center justify-center">
          {([1, 2, 3, 4] as Step[]).map((n, index) => {
            const isActive = step === n;
            const isCompleted = step > n;
            const canJump = n < step;
            return (
              <div key={n} className="flex items-center">
                <button
                  type="button"
                  disabled={!canJump}
                  onClick={() => {
                    if (canJump) {
                      setErrors({});
                      setStep(n);
                    }
                  }}
                  aria-label={`Step ${n}`}
                  className={cn(
                    "flex size-7 items-center justify-center rounded-full text-xs font-semibold transition",
                    isActive
                      ? "bg-[#093566] text-white shadow-xs"
                      : isCompleted
                        ? "bg-[#093566]/15 text-[#093566] hover:bg-[#093566]/25"
                        : "bg-[#E2E8F0] text-[#64748B]",
                    !canJump && "cursor-default",
                  )}
                >
                  {isCompleted ? <Check className="size-3.5" /> : n}
                </button>
                {index < 3 ? (
                  <span
                    className={cn(
                      "mx-2 h-px w-8 sm:w-10",
                      step > n ? "bg-[#093566]" : "bg-[#E2E8F0]",
                    )}
                  />
                ) : null}
              </div>
            );
          })}
        </div>

        {/* Step Header */}
        <div className="mt-6">
          <p className="text-[11px] font-bold tracking-[0.1em] text-[#093566] uppercase">
            Step {step} of 4
          </p>
          <h1 className="mt-1 text-xl font-bold tracking-tight text-[#0F172A]">
            {STEP_META[step].title}
          </h1>
          <p className="mt-1 text-[13px] text-[#64748B]">
            {STEP_META[step].subtitle}
          </p>
        </div>

        {apiError ? (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-3 text-[13px] text-[#DC2626]"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{apiError}</span>
          </div>
        ) : null}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (step < 4) handleNext();
            else void handleSubmit(e);
          }}
          noValidate
          className="mt-6"
        >
          {/* STEP 1: SELECT ACCOUNT TYPE */}
          {step === 1 ? (
            <div className="space-y-3">
              {ACCOUNT_CATEGORIES.map((category) => {
                const Icon = category.icon;
                const selected = accountType === category.value;
                return (
                  <button
                    key={category.value}
                    type="button"
                    onClick={() => setAccountType(category.value)}
                    aria-pressed={selected}
                    className={cn(
                      "flex w-full items-center gap-4 rounded-xl border p-4 text-left transition",
                      selected
                        ? "border-[#093566] bg-[#F4F8FC] ring-2 ring-[#093566]/15"
                        : "border-[#E2E8F0] bg-white hover:border-[#CBD5E1] hover:bg-[#F8FAFC]",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-10 shrink-0 items-center justify-center rounded-lg border transition",
                        selected
                          ? "border-[#093566]/20 bg-[#093566] text-white"
                          : "border-[#E2E8F0] bg-[#F1F5F9] text-[#475569]",
                      )}
                    >
                      <Icon className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-[#0F172A]">
                        {category.label}
                      </span>
                      <span className="mt-0.5 block text-xs leading-5 text-[#64748B]">
                        {category.description}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "flex size-5 shrink-0 items-center justify-center rounded-full border transition",
                        selected
                          ? "border-[#093566] bg-[#093566] text-white"
                          : "border-[#CBD5E1] bg-white",
                      )}
                    >
                      {selected ? <Check className="size-3" /> : null}
                    </span>
                  </button>
                );
              })}

              <div className="flex justify-end pt-3">
                <button
                  type="submit"
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#093566] px-5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#062447]"
                >
                  Continue
                  <ArrowRight className="size-4" />
                </button>
              </div>
            </div>
          ) : null}

          {/* STEP 2: ACCOUNT INFORMATION */}
          {step === 2 ? (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
                    First name <span className="text-[#DC2626]">*</span>
                  </label>
                  <input
                    type="text"
                    value={firstName}
                    onChange={(e) => {
                      setFirstName(e.target.value);
                      clearFieldError("firstName");
                    }}
                    placeholder="First name"
                    className={inputClass(Boolean(errors.firstName))}
                  />
                  {errors.firstName ? (
                    <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#DC2626]">
                      <AlertCircle className="size-3 shrink-0" />
                      {errors.firstName}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
                    Last name <span className="text-[#DC2626]">*</span>
                  </label>
                  <input
                    type="text"
                    value={lastName}
                    onChange={(e) => {
                      setLastName(e.target.value);
                      clearFieldError("lastName");
                    }}
                    placeholder="Last name"
                    className={inputClass(Boolean(errors.lastName))}
                  />
                  {errors.lastName ? (
                    <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#DC2626]">
                      <AlertCircle className="size-3 shrink-0" />
                      {errors.lastName}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
                    Work email <span className="text-[#DC2626]">*</span>
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      clearFieldError("email");
                    }}
                    placeholder="you@institution.et"
                    className={inputClass(Boolean(errors.email))}
                  />
                  {errors.email ? (
                    <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#DC2626]">
                      <AlertCircle className="size-3 shrink-0" />
                      {errors.email}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
                    Phone number <span className="text-[#DC2626]">*</span>
                  </label>
                  <div
                    className={cn(
                      "flex h-11 w-full overflow-hidden rounded-lg border bg-white transition",
                      errors.phone
                        ? "border-[#DC2626] focus-within:border-[#DC2626] focus-within:ring-3 focus-within:ring-[#DC2626]/10"
                        : "border-[#CBD5E1] hover:border-[#94A3B8] focus-within:border-[#093566] focus-within:ring-3 focus-within:ring-[#093566]/10",
                    )}
                  >
                    <Select
                      aria-label="Country dial code"
                      value={countryDial}
                      onChange={(e) => setCountryDial(e.target.value)}
                      menuMinWidth={130}
                      className="h-full w-auto shrink-0 rounded-none border-0 border-r border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-xs font-semibold text-[#1E293B] focus-visible:ring-0"
                    >
                      {DIAL_CODES.map((dial) => (
                        <option key={dial.code} value={dial.code}>
                          {dial.label}
                        </option>
                      ))}
                    </Select>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => {
                        setPhone(e.target.value);
                        clearFieldError("phone");
                      }}
                      placeholder="91 123 4567"
                      className="h-full min-w-0 flex-1 bg-transparent px-3 text-sm text-[#1E293B] outline-none placeholder:text-[#94A3B8]"
                    />
                  </div>
                  {errors.phone ? (
                    <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#DC2626]">
                      <AlertCircle className="size-3 shrink-0" />
                      {errors.phone}
                    </p>
                  ) : null}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
                  Role / Title
                </label>
                <input
                  type="text"
                  value={position}
                  onChange={(e) => setPosition(e.target.value)}
                  placeholder="Authorized Representative"
                  className={inputClass(false)}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
                    Password <span className="text-[#DC2626]">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        clearFieldError("password");
                      }}
                      placeholder="At least 8 characters"
                      className={inputClass(Boolean(errors.password), "pr-11")}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-[#64748B] transition hover:bg-[#F1F5F9] hover:text-[#1E293B]"
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                  {errors.password ? (
                    <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#DC2626]">
                      <AlertCircle className="size-3 shrink-0" />
                      {errors.password}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
                    Confirm password <span className="text-[#DC2626]">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirm ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        clearFieldError("confirmPassword");
                      }}
                      placeholder="Type password to confirm"
                      className={inputClass(Boolean(errors.confirmPassword), "pr-11")}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm((v) => !v)}
                      aria-label={showConfirm ? "Hide password" : "Show password"}
                      className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-[#64748B] transition hover:bg-[#F1F5F9] hover:text-[#1E293B]"
                    >
                      {showConfirm ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                  {errors.confirmPassword ? (
                    <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#DC2626]">
                      <AlertCircle className="size-3 shrink-0" />
                      {errors.confirmPassword}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="flex items-center justify-between pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setErrors({});
                    setStep(1);
                  }}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-4 text-xs font-semibold text-[#334155] transition hover:bg-[#F8FAFC]"
                >
                  <ArrowLeft className="size-4" />
                  Back
                </button>
                <button
                  type="submit"
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#093566] px-5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#062447]"
                >
                  Continue
                  <ArrowRight className="size-4" />
                </button>
              </div>
            </div>
          ) : null}

          {/* STEP 3: ORGANIZATION DETAILS */}
          {step === 3 ? (
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
                  Legal organization name <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  type="text"
                  value={orgName}
                  onChange={(e) => {
                    setOrgName(e.target.value);
                    clearFieldError("orgName");
                  }}
                  placeholder="e.g., Abyssinia Infrastructure Works PLC"
                  className={inputClass(Boolean(errors.orgName))}
                />
                {errors.orgName ? (
                  <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#DC2626]">
                    <AlertCircle className="size-3 shrink-0" />
                    {errors.orgName}
                  </p>
                ) : null}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
                    Registration / License No. <span className="text-[#DC2626]">*</span>
                  </label>
                  <input
                    type="text"
                    value={registrationNumber}
                    onChange={(e) => {
                      setRegistrationNumber(e.target.value);
                      clearFieldError("registrationNumber");
                    }}
                    placeholder="REG-2026-001"
                    className={inputClass(Boolean(errors.registrationNumber))}
                  />
                  {errors.registrationNumber ? (
                    <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#DC2626]">
                      <AlertCircle className="size-3 shrink-0" />
                      {errors.registrationNumber}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
                    Tax ID (TIN) <span className="text-[#DC2626]">*</span>
                  </label>
                  <input
                    type="text"
                    value={tin}
                    onChange={(e) => {
                      setTin(e.target.value);
                      clearFieldError("tin");
                    }}
                    placeholder="0012345678"
                    className={inputClass(Boolean(errors.tin))}
                  />
                  {errors.tin ? (
                    <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#DC2626]">
                      <AlertCircle className="size-3 shrink-0" />
                      {errors.tin}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
                    Country
                  </label>
                  <Select
                    value={country}
                    onChange={(e) => {
                      setCountry(e.target.value);
                      setRegion(REGIONS[e.target.value]?.[0] ?? "");
                    }}
                    className="h-11 rounded-lg border-[#CBD5E1] px-3.5 text-sm text-[#1E293B]"
                  >
                    {COUNTRIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
                    Region
                  </label>
                  <Select
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    className="h-11 rounded-lg border-[#CBD5E1] px-3.5 text-sm text-[#1E293B]"
                  >
                    {availableRegions.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
                    City <span className="text-[#DC2626]">*</span>
                  </label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => {
                      setCity(e.target.value);
                      clearFieldError("city");
                    }}
                    placeholder="Addis Ababa"
                    className={inputClass(Boolean(errors.city))}
                  />
                  {errors.city ? (
                    <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#DC2626]">
                      <AlertCircle className="size-3 shrink-0" />
                      {errors.city}
                    </p>
                  ) : null}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
                  Business address <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => {
                    setAddress(e.target.value);
                    clearFieldError("address");
                  }}
                  placeholder="Bole Sub-city, Woreda 03"
                  className={inputClass(Boolean(errors.address))}
                />
                {errors.address ? (
                  <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#DC2626]">
                    <AlertCircle className="size-3 shrink-0" />
                    {errors.address}
                  </p>
                ) : null}
              </div>

              <div className="flex items-center justify-between pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setErrors({});
                    setStep(2);
                  }}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-4 text-xs font-semibold text-[#334155] transition hover:bg-[#F8FAFC]"
                >
                  <ArrowLeft className="size-4" />
                  Back
                </button>
                <button
                  type="submit"
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#093566] px-5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#062447]"
                >
                  Continue
                  <ArrowRight className="size-4" />
                </button>
              </div>
            </div>
          ) : null}

          {/* STEP 4: VERIFICATION & CONSENT */}
          {step === 4 ? (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs">
                  <p className="font-semibold tracking-wider text-[#64748B] uppercase">
                    Organization
                  </p>
                  <dl className="mt-3 space-y-2">
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#64748B]">Account type</dt>
                      <dd className="font-semibold text-[#0F172A]">
                        {selectedCategory.label}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#64748B]">Legal name</dt>
                      <dd className="text-right font-semibold text-[#0F172A]">{orgName}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#64748B]">Registration No.</dt>
                      <dd className="font-mono font-semibold text-[#0F172A]">
                        {registrationNumber}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#64748B]">TIN</dt>
                      <dd className="font-mono font-semibold text-[#0F172A]">{tin}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#64748B]">Location</dt>
                      <dd className="text-right font-medium text-[#0F172A]">
                        {city}, {region}, {country}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs">
                  <p className="font-semibold tracking-wider text-[#64748B] uppercase">
                    Authorized Representative
                  </p>
                  <dl className="mt-3 space-y-2">
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#64748B]">Full name</dt>
                      <dd className="font-semibold text-[#0F172A]">
                        {firstName} {lastName}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#64748B]">Title</dt>
                      <dd className="font-medium text-[#0F172A]">
                        {position.trim() || "Authorized Representative"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#64748B]">Email</dt>
                      <dd className="font-medium text-[#0F172A]">{email}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#64748B]">Phone</dt>
                      <dd className="font-mono font-medium text-[#0F172A]">
                        {countryDial} {phone}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>

              <div className="flex items-start gap-3 rounded-xl border border-[#DCE8F5] bg-[#F3F8FD] p-4 text-xs leading-5 text-[#093566]">
                <ShieldCheck className="mt-0.5 size-4 shrink-0" />
                <div>
                  <p className="font-semibold">Institutional Verification Policy</p>
                  <p className="mt-0.5 text-[#334155]">
                    Self-registered accounts remain pending verification until approved by the
                    NGELP Platform Operator. Regulator and Platform Operator privileges cannot be
                    self-assigned.
                  </p>
                </div>
              </div>

              <div>
                <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-[#E2E8F0] p-3.5 transition hover:border-[#CBD5E1]">
                  <input
                    type="checkbox"
                    checked={agreed}
                    onChange={(e) => {
                      setAgreed(e.target.checked);
                      clearFieldError("agreed");
                    }}
                    className="mt-0.5 size-4 rounded border-[#CBD5E1] accent-[#093566]"
                  />
                  <span className="text-xs leading-5 text-[#475569]">
                    I confirm that I am authorized to register this organization and agree to the{" "}
                    <span className="font-semibold text-[#093566]">Terms of Service</span> and{" "}
                    <span className="font-semibold text-[#093566]">Privacy Policy</span> of NGELP.
                  </span>
                </label>
                {errors.agreed ? (
                  <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-[#DC2626]">
                    <AlertCircle className="size-3.5 shrink-0" />
                    {errors.agreed}
                  </p>
                ) : null}
              </div>

              <div className="flex items-center justify-between pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setErrors({});
                    setStep(3);
                  }}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-4 text-xs font-semibold text-[#334155] transition hover:bg-[#F8FAFC]"
                >
                  <ArrowLeft className="size-4" />
                  Back
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#093566] px-6 text-sm font-semibold text-white shadow-xs transition hover:bg-[#062447] disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <>
                      <LoaderCircle className="size-4 animate-spin" />
                      Submitting…
                    </>
                  ) : (
                    <>
                      Submit Registration
                      <ArrowRight className="size-4" />
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : null}
        </form>

        {/* Card Footer */}
        <div className="mt-6 border-t border-[#F1F5F9] pt-5 text-center text-xs text-[#64748B]">
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-semibold text-[#093566] transition hover:text-[#062447] hover:underline"
          >
            Sign in
          </Link>
        </div>
        </div>
      </div>
    </AuthShell>
  );
}
