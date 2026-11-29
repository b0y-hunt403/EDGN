"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  QrCode,
  ShieldCheck,
} from "lucide-react";

import { AuthShell } from "@/components/auth/auth-shell";
import { useAuth } from "@/store/auth-store";
import { roleHome } from "@/config/roles";
import { cn } from "@/lib/utils";

const DEMO_PASSWORD = "Demo#2026";

const DEMO_ACCOUNTS = [
  { label: "Applicant", email: "applicant@ecwexample.test", phone: "911000006" },
  { label: "Beneficiary", email: "beneficiary@erpaexample.test", phone: "911000007" },
  { label: "Issuer maker", email: "maker@dbexample.test", phone: "911000002" },
  { label: "Issuer checker", email: "checker@dbexample.test", phone: "911000003" },
  { label: "Issuer approver", email: "approver@dbexample.test", phone: "911000004" },
  { label: "Issuer signatory", email: "signatory@dbexample.test", phone: "911000005" },
  { label: "Platform operator", email: "operator@ngelp.local", phone: "911000001" },
  { label: "Regulator", email: "regulator@eraexample.test", phone: "911000008" },
] as const;

const DIAL_CODES = [
  { code: "+251", label: "ET +251" },
  { code: "+254", label: "KE +254" },
  { code: "+234", label: "NG +234" },
] as const;

type LoginMode = "email" | "phone";

export function LoginPage() {
  const router = useRouter();
  const {
    usesIdentityProvider,
    beginLogin,
    loginWithCredentials,
    error,
    clearError,
  } = useAuth();

  const [mode, setMode] = useState<LoginMode>("email");
  const [identifierInput, setIdentifierInput] = useState("");
  const [countryCode, setCountryCode] = useState("+251");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ssoBusy, setSsoBusy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{
    identifier?: string;
    password?: string;
  }>({});

  useEffect(() => {
    clearError();
  }, [clearError]);

  function switchMode(nextMode: LoginMode) {
    setMode(nextMode);
    setFieldErrors({});
    clearError();
  }

  function validate(): boolean {
    const next: { identifier?: string; password?: string } = {};
    if (mode === "email") {
      const trimmed = identifierInput.trim();
      if (!trimmed) {
        next.identifier = "Email or username is required.";
      } else if (trimmed.includes("@")) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
          next.identifier = "Enter a valid email address.";
        }
      } else if (/\s/.test(trimmed) || trimmed.length < 2) {
        next.identifier = "Enter a valid username or email address.";
      }
    } else {
      const digits = phone.replace(/\D/g, "");
      if (!digits) {
        next.identifier = "Phone number is required.";
      } else if (digits.length < 9 || digits.length > 12) {
        next.identifier = "Enter a valid phone number (e.g. 911000006).";
      }
    }
    if (!password) {
      next.password = "Password is required.";
    }
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearError();
    if (!validate()) return;
    setBusy(true);
    try {
      const identifier =
        mode === "email"
          ? identifierInput.trim()
          : `${countryCode}${phone.replace(/\D/g, "").replace(/^0+/, "")}`;
      const user = await loginWithCredentials(identifier, password, rememberMe);
      router.replace(roleHome[user.roleId] ?? "/applicant");
    } catch {
      // Auth store exposes the normalized API error message.
    } finally {
      setBusy(false);
    }
  }

  async function handleIdentityProviderLogin() {
    setSsoBusy(true);
    clearError();
    try {
      await beginLogin();
    } catch {
      // Auth store exposes the normalized OIDC error message.
    } finally {
      setSsoBusy(false);
    }
  }

  function fillDemoAccount(account: (typeof DEMO_ACCOUNTS)[number]) {
    if (mode === "email") {
      setIdentifierInput(account.email);
    } else {
      setCountryCode("+251");
      setPhone(account.phone);
    }
    setPassword(DEMO_PASSWORD);
    setFieldErrors({});
    clearError();
  }

  return (
    <AuthShell maxWidth="max-w-[1160px]">
      <div className="space-y-7">
        <div className="text-center">
          <h1 className="text-[30px] font-bold tracking-[0.14em] text-[#0F172A] uppercase sm:text-[32px]">
            WELCOME
          </h1>
          <div className="mx-auto mt-2.5 h-[3px] w-12 rounded-full bg-[#0B4A7D]" />
        </div>

        <div className="bg-white shadow-[0_20px_50px_-24px_rgba(15,23,42,0.18)]">
          <div className="grid md:min-h-[520px] md:grid-cols-2">
            {/* Left Section: Sign In */}
            <div className="flex flex-col justify-center p-8 sm:px-12 sm:py-14 lg:px-14 lg:py-16">
              <div className="mb-7 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-[18px] font-semibold text-[#1E293B]">
                  Log in for full account access
                </h2>
                <div
                  role="tablist"
                  aria-label="Sign in method"
                  className="inline-flex rounded-full border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 text-xs"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === "email"}
                    onClick={() => switchMode("email")}
                    className={cn(
                      "rounded-full px-3 py-1 font-medium transition",
                      mode === "email"
                        ? "bg-[#0B4A7D] text-white"
                        : "text-[#64748B] hover:text-[#1E293B]",
                    )}
                  >
                    Email / User
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === "phone"}
                    onClick={() => switchMode("phone")}
                    className={cn(
                      "rounded-full px-3 py-1 font-medium transition",
                      mode === "phone"
                        ? "bg-[#0B4A7D] text-white"
                        : "text-[#64748B] hover:text-[#1E293B]",
                    )}
                  >
                    Phone
                  </button>
                </div>
              </div>

              {error ? (
                <div
                  role="alert"
                  className="mb-5 flex items-start gap-2.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-3 text-[13px] text-[#DC2626]"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  <span>{error}</span>
                </div>
              ) : null}

              <form onSubmit={handleSubmit} noValidate className="space-y-5">
                {mode === "email" ? (
                  <div>
                    <label
                      htmlFor="identifier"
                      className={cn(
                        "mb-1.5 block text-xs font-semibold",
                        fieldErrors.identifier ? "text-[#DC2626]" : "text-[#475569]",
                      )}
                    >
                      Email or username
                    </label>
                    <input
                      id="identifier"
                      name="identifier"
                      type="text"
                      autoComplete="username"
                      value={identifierInput}
                      onChange={(event) => {
                        setIdentifierInput(event.target.value);
                        if (fieldErrors.identifier) {
                          setFieldErrors((current) => ({ ...current, identifier: undefined }));
                        }
                      }}
                      placeholder="Email or username"
                      aria-invalid={Boolean(fieldErrors.identifier)}
                      aria-describedby={fieldErrors.identifier ? "identifier-error" : undefined}
                      className={cn(
                        "h-11 w-full rounded-full border bg-white px-5 text-sm text-[#1E293B] outline-none transition placeholder:text-[#94A3B8]",
                        fieldErrors.identifier
                          ? "border-[#DC2626] focus:border-[#DC2626] focus:ring-3 focus:ring-[#DC2626]/10"
                          : "border-[#94A3B8]/80 focus:border-[#0B4A7D] focus:ring-3 focus:ring-[#0B4A7D]/10",
                      )}
                    />
                    {fieldErrors.identifier ? (
                      <p
                        id="identifier-error"
                        className="mt-1.5 flex items-center gap-1.5 pl-2 text-xs font-medium text-[#DC2626]"
                      >
                        <AlertCircle className="size-3.5 shrink-0" />
                        <span>{fieldErrors.identifier}</span>
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <div>
                    <label
                      htmlFor="phone"
                      className={cn(
                        "mb-1.5 block text-xs font-semibold",
                        fieldErrors.identifier ? "text-[#DC2626]" : "text-[#475569]",
                      )}
                    >
                      Phone number
                    </label>
                    <div
                      className={cn(
                        "flex h-11 w-full overflow-hidden rounded-full border bg-white transition",
                        fieldErrors.identifier
                          ? "border-[#DC2626] focus-within:border-[#DC2626] focus-within:ring-3 focus-within:ring-[#DC2626]/10"
                          : "border-[#94A3B8]/80 focus-within:border-[#0B4A7D] focus-within:ring-3 focus-within:ring-[#0B4A7D]/10",
                      )}
                    >
                      <select
                        aria-label="Country dial code"
                        value={countryCode}
                        onChange={(event) => setCountryCode(event.target.value)}
                        className="h-full shrink-0 border-r border-[#E2E8F0] bg-[#F8FAFC] pl-4 pr-2.5 text-xs font-semibold text-[#1E293B] outline-none"
                      >
                        {DIAL_CODES.map((dial) => (
                          <option key={dial.code} value={dial.code}>
                            {dial.label}
                          </option>
                        ))}
                      </select>
                      <input
                        id="phone"
                        name="phone"
                        type="tel"
                        autoComplete="tel"
                        inputMode="tel"
                        value={phone}
                        onChange={(event) => {
                          setPhone(event.target.value);
                          if (fieldErrors.identifier) {
                            setFieldErrors((current) => ({ ...current, identifier: undefined }));
                          }
                        }}
                        placeholder="911000006"
                        aria-invalid={Boolean(fieldErrors.identifier)}
                        aria-describedby={fieldErrors.identifier ? "identifier-error" : undefined}
                        className="h-full min-w-0 flex-1 bg-transparent px-4 text-sm text-[#1E293B] outline-none placeholder:text-[#94A3B8]"
                      />
                    </div>
                    {fieldErrors.identifier ? (
                      <p
                        id="identifier-error"
                        className="mt-1.5 flex items-center gap-1.5 pl-2 text-xs font-medium text-[#DC2626]"
                      >
                        <AlertCircle className="size-3.5 shrink-0" />
                        <span>{fieldErrors.identifier}</span>
                      </p>
                    ) : null}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="password"
                    className={cn(
                      "mb-1.5 block text-xs font-semibold",
                      fieldErrors.password ? "text-[#DC2626]" : "text-[#475569]",
                    )}
                  >
                    Password
                  </label>
                  <div className="relative w-full">
                    <input
                      id="password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      value={password}
                      onChange={(event) => {
                        setPassword(event.target.value);
                        if (fieldErrors.password) {
                          setFieldErrors((current) => ({ ...current, password: undefined }));
                        }
                      }}
                      placeholder="Password"
                      aria-invalid={Boolean(fieldErrors.password)}
                      aria-describedby={fieldErrors.password ? "password-error" : undefined}
                      className={cn(
                        "h-11 w-full rounded-full border bg-white pl-5 pr-12 text-sm text-[#1E293B] outline-none transition placeholder:text-[#94A3B8]",
                        fieldErrors.password
                          ? "border-[#DC2626] focus:border-[#DC2626] focus:ring-3 focus:ring-[#DC2626]/10"
                          : "border-[#94A3B8]/80 focus:border-[#0B4A7D] focus:ring-3 focus:ring-[#0B4A7D]/10",
                      )}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((value) => !value)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-2.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-full text-[#64748B] transition hover:bg-[#F1F5F9] hover:text-[#0B4A7D]"
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                  {fieldErrors.password ? (
                    <p
                      id="password-error"
                      className="mt-1.5 flex items-center gap-1.5 pl-2 text-xs font-medium text-[#DC2626]"
                    >
                      <AlertCircle className="size-3.5 shrink-0" />
                      <span>{fieldErrors.password}</span>
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <Link
                    href="/forgot-password"
                    className="text-xs font-medium text-[#0B4A7D] underline underline-offset-2 transition hover:text-[#083861]"
                  >
                    Forgot password?
                  </Link>

                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#64748B]">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(event) => setRememberMe(event.target.checked)}
                      className="size-3.5 rounded border-[#CBD5E1] accent-[#0B4A7D]"
                    />
                    Keep me signed in
                  </label>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={busy || ssoBusy}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#0B4A7D] px-8 text-sm font-semibold text-white shadow-xs transition hover:bg-[#083861] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0B4A7D]/20 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {busy ? (
                      <>
                        <LoaderCircle className="size-4 animate-spin" />
                        Signing in…
                      </>
                    ) : (
                      "Sign in"
                    )}
                  </button>
                </div>
              </form>
            </div>

            {/* Right Section: Secondary Access & Verification (Equal Width & Height) */}
            <div className="flex flex-col justify-center bg-white p-8 sm:px-12 sm:py-14 lg:px-14 lg:py-16">
              <h2 className="text-[18px] font-semibold text-[#1E293B]">
                Other access
              </h2>

              <div className="mt-7 space-y-7">
                <div>
                  <p className="mb-3 text-xs font-semibold tracking-wider text-[#64748B] uppercase">
                    Organizations &amp; Issuers
                  </p>
                  <button
                    type="button"
                    onClick={handleIdentityProviderLogin}
                    disabled={busy || ssoBusy}
                    className="group flex w-full items-center justify-between gap-3 border border-[#E2E8F0] bg-white px-4 py-3.5 text-left text-[13px] font-medium text-[#0B4A7D] transition hover:border-[#0B4A7D]/40 hover:bg-[#F3F8FD] disabled:opacity-60"
                  >
                    <span className="flex items-center gap-2.5">
                      {ssoBusy ? (
                        <LoaderCircle className="size-4 animate-spin shrink-0" />
                      ) : (
                        <KeyRound className="size-4 shrink-0" />
                      )}
                      <span>Sign in with your organisation SSO</span>
                    </span>
                    <ArrowRight className="size-4 shrink-0 text-[#94A3B8] transition group-hover:translate-x-0.5 group-hover:text-[#0B4A7D]" />
                  </button>
                </div>

                <div>
                  <p className="mb-3 text-xs font-semibold tracking-wider text-[#64748B] uppercase">
                    Public &amp; Verification
                  </p>
                  <ul className="space-y-3 text-[13px]">
                    <li>
                      <Link
                        href="/verify"
                        className="group flex w-full items-center justify-between gap-3 border border-[#E2E8F0] bg-white px-4 py-3.5 font-medium text-[#0B4A7D] transition hover:border-[#0B4A7D]/40 hover:bg-[#F3F8FD]"
                      >
                        <span className="flex items-center gap-2.5">
                          <QrCode className="size-4 shrink-0" />
                          <span>Verify a guarantee certificate</span>
                        </span>
                        <ArrowRight className="size-4 shrink-0 text-[#94A3B8] transition group-hover:translate-x-0.5 group-hover:text-[#0B4A7D]" />
                      </Link>
                    </li>
                    <li>
                      <Link
                        href="/verify/help"
                        className="group flex w-full items-center justify-between gap-3 border border-[#E2E8F0] bg-white px-4 py-3.5 font-medium text-[#0B4A7D] transition hover:border-[#0B4A7D]/40 hover:bg-[#F3F8FD]"
                      >
                        <span className="flex items-center gap-2.5">
                          <ShieldCheck className="size-4 shrink-0" />
                          <span>Verification guide</span>
                        </span>
                        <ArrowRight className="size-4 shrink-0 text-[#94A3B8] transition group-hover:translate-x-0.5 group-hover:text-[#0B4A7D]" />
                      </Link>
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Single Create Account Prompt Below Cards */}
        <p className="text-center text-[13px] text-[#475569]">
          New here?{" "}
          <Link
            href="/signup"
            className="font-semibold text-[#0B4A7D] underline underline-offset-2 hover:text-[#083861]"
          >
            Create an account
          </Link>{" "}
          to connect to NGELP services.
        </p>

        {/* Demo Stakeholder Quick-Fill (Local Dev Only) */}
        {!usesIdentityProvider ? (
          <details className="group rounded-xl border border-[#E2E8F0] bg-white px-5 py-3.5">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-xs font-semibold text-[#1E293B]">
              <span>Demo stakeholder credentials (local sandbox)</span>
              <span className="text-[11px] font-medium text-[#0B4A7D] group-open:hidden">
                Show accounts
              </span>
              <span className="hidden text-[11px] font-medium text-[#64748B] group-open:inline">
                Hide
              </span>
            </summary>
            <p className="mt-2 text-[11px] leading-5 text-[#64748B]">
              Click an identity below to populate credentials (password:{" "}
              <code className="rounded bg-[#F1F5F9] px-1.5 py-0.5 font-mono text-[11px] text-[#1E293B]">
                {DEMO_PASSWORD}
              </code>
              ).
            </p>
            <div className="mt-2.5 grid gap-1.5 sm:grid-cols-4">
              {DEMO_ACCOUNTS.map((account) => (
                <button
                  key={account.email}
                  type="button"
                  onClick={() => fillDemoAccount(account)}
                  className="rounded-lg border border-[#E2E8F0]/70 px-2.5 py-2 text-left transition hover:border-[#0B4A7D]/40 hover:bg-[#F8FAFC]"
                >
                  <span className="block text-[11px] font-semibold text-[#1E293B]">
                    {account.label}
                  </span>
                  <span className="block truncate text-[10px] text-[#64748B]">
                    {mode === "email" ? account.email : `+251 ${account.phone}`}
                  </span>
                </button>
              ))}
            </div>
          </details>
        ) : null}
      </div>
    </AuthShell>
  );
}
