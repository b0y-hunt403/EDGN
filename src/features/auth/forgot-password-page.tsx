"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, CheckCircle2, LoaderCircle } from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";
import { useAuth } from "@/store/auth-store";
import { cn } from "@/lib/utils";

export function ForgotPasswordPage() {
  const { forgotPassword } = useAuth();
  const [identifier, setIdentifier] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    const trimmed = identifier.trim();
    if (!trimmed) {
      setError("Enter your registered work email address or phone number.");
      return;
    }
    if (trimmed.includes("@") && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError("Please enter a valid email address.");
      return;
    }
    setBusy(true);
    try {
      const response = await forgotPassword(trimmed);
      setConfirmation(response.message);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to process password recovery right now.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell maxWidth="max-w-[540px]">
      <div className="rounded-xl border border-[#94A3B8] bg-white p-7 shadow-[0_20px_50px_-24px_rgba(15,23,42,0.24)] sm:p-9">
        <div className="mb-6">
          <h1 className="text-[22px] font-semibold tracking-tight text-[#1E293B]">
            Reset your password
          </h1>
          <p className="mt-1.5 text-[13px] leading-5 text-[#64748B]">
            Enter your registered work email or phone number to request a credential reset.
          </p>
        </div>

        {confirmation ? (
          <div className="space-y-5 text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-[#E7F5EC] text-[#15803D]">
              <CheckCircle2 className="size-6" />
            </div>
            <p className="text-sm leading-6 text-[#1E293B]">{confirmation}</p>
            <Link
              href="/login"
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#0B4A7D] text-sm font-semibold text-white transition hover:bg-[#083861]"
            >
              <ArrowLeft className="size-4" />
              Back to Sign in
            </Link>
          </div>
        ) : (
          <>
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="recovery-identifier"
                  className={cn(
                    "mb-1.5 block text-xs font-semibold",
                    error ? "text-[#DC2626]" : "text-[#475569]",
                  )}
                >
                  Work email or phone
                </label>
                <input
                  id="recovery-identifier"
                  type="text"
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    if (error) setError("");
                  }}
                  placeholder="name@institution.et or +251911000006"
                  aria-invalid={Boolean(error)}
                  className={cn(
                    "h-11 w-full rounded-full border bg-white px-5 text-sm text-[#1E293B] outline-none transition placeholder:text-[#94A3B8]",
                    error
                      ? "border-[#DC2626] focus:border-[#DC2626] focus:ring-3 focus:ring-[#DC2626]/10"
                      : "border-[#94A3B8]/80 focus:border-[#0B4A7D] focus:ring-3 focus:ring-[#0B4A7D]/10",
                  )}
                />
                {error ? (
                  <p className="mt-1.5 flex items-center gap-1.5 pl-2 text-xs font-medium text-[#DC2626]">
                    <AlertCircle className="size-3.5 shrink-0" />
                    <span>{error}</span>
                  </p>
                ) : null}
              </div>

              <button
                type="submit"
                disabled={busy}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#0B4A7D] text-sm font-semibold text-white shadow-xs transition hover:bg-[#083861] disabled:opacity-60"
              >
                {busy ? (
                  <>
                    <LoaderCircle className="size-4 animate-spin" />
                    Submitting…
                  </>
                ) : (
                  "Request password reset"
                )}
              </button>
            </form>

            <div className="mt-6 border-t border-[#F1F5F9] pt-5 text-center text-xs text-[#64748B]">
              Remember your password?{" "}
              <Link
                href="/login"
                className="font-semibold text-[#0B4A7D] underline underline-offset-2 hover:text-[#083861]"
              >
                Sign in
              </Link>
            </div>
          </>
        )}
      </div>
    </AuthShell>
  );
}
