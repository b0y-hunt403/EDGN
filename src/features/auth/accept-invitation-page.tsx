"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, ArrowLeft, CheckCircle2, KeyRound, LoaderCircle } from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";
import { ApiClient } from "@/lib/api-client";
import { config } from "@/config/runtime";
import { cn } from "@/lib/utils";

function AcceptInvitationInner() {
  const params = useSearchParams();
  const router = useRouter();
  const [token, setToken] = useState(params.get("token") ?? "");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (token.trim().length < 16) {
      setError("Enter a valid invitation token (at least 16 characters).");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const client = new ApiClient({ baseUrl: config.apiBaseUrl, anonymous: true });
      await client.post("/api/v1/auth/accept-invitation", {
        token: token.trim(),
        password,
        fullName: fullName.trim() || undefined,
        phone: phone.trim() || undefined,
      });
      setDone(true);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to accept invitation. The token may be expired or already used.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell maxWidth="max-w-[540px]">
      <div className="rounded-xl border border-[#94A3B8] bg-white p-7 shadow-[0_20px_50px_-24px_rgba(15,23,42,0.24)] sm:p-9">
        <div className="mb-6 flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF4FA] text-[#093566]">
            <KeyRound className="size-5" />
          </div>
          <div>
            <h1 className="text-[22px] font-semibold tracking-tight text-[#1E293B]">
              Activate institutional account
            </h1>
            <p className="mt-1 text-[13px] leading-5 text-[#64748B]">
              Complete your NGELP user invitation by confirming your token and setting a strong password.
            </p>
          </div>
        </div>

        {done ? (
          <div className="space-y-5 text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-[#E7F5EC] text-[#15803D]">
              <CheckCircle2 className="size-6" />
            </div>
            <p className="text-sm leading-6 text-[#1E293B]">
              Your institutional account is now active. Sign in with your work email and newly configured password.
            </p>
            <button
              type="button"
              onClick={() => router.push("/login")}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#093566] text-sm font-semibold text-white transition hover:bg-[#062447]"
            >
              Proceed to Sign in
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div>
              <label
                htmlFor="inv-token"
                className="mb-1.5 block text-xs font-semibold text-[#475569]"
              >
                Invitation token
              </label>
              <input
                id="inv-token"
                type="text"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste single-use invitation token"
                className="h-11 w-full rounded-full border border-[#94A3B8]/80 bg-white px-5 font-mono text-xs text-[#1E293B] outline-none focus:border-[#093566] focus:ring-3 focus:ring-[#093566]/10"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="inv-name"
                  className="mb-1.5 block text-xs font-semibold text-[#475569]"
                >
                  Full name (optional)
                </label>
                <input
                  id="inv-name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Confirm full name"
                  className="h-11 w-full rounded-full border border-[#94A3B8]/80 bg-white px-5 text-sm text-[#1E293B] outline-none focus:border-[#093566]"
                />
              </div>
              <div>
                <label
                  htmlFor="inv-phone"
                  className="mb-1.5 block text-xs font-semibold text-[#475569]"
                >
                  Phone (optional)
                </label>
                <input
                  id="inv-phone"
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+251911000000"
                  className="h-11 w-full rounded-full border border-[#94A3B8]/80 bg-white px-5 text-sm text-[#1E293B] outline-none focus:border-[#093566]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="inv-pass"
                className="mb-1.5 block text-xs font-semibold text-[#475569]"
              >
                New password
              </label>
              <input
                id="inv-pass"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className={cn(
                  "h-11 w-full rounded-full border bg-white px-5 text-sm text-[#1E293B] outline-none transition",
                  error
                    ? "border-[#DC2626]"
                    : "border-[#94A3B8]/80 focus:border-[#093566]",
                )}
              />
            </div>

            <div>
              <label
                htmlFor="inv-confirm"
                className="mb-1.5 block text-xs font-semibold text-[#475569]"
              >
                Confirm password
              </label>
              <input
                id="inv-confirm"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="h-11 w-full rounded-full border border-[#94A3B8]/80 bg-white px-5 text-sm text-[#1E293B] outline-none focus:border-[#093566]"
              />
            </div>

            {error ? (
              <p className="flex items-center gap-1.5 pl-2 text-xs font-medium text-[#DC2626]">
                <AlertCircle className="size-3.5 shrink-0" />
                <span>{error}</span>
              </p>
            ) : null}

            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#093566] text-sm font-semibold text-white shadow-xs transition hover:bg-[#062447] disabled:opacity-60"
            >
              {busy ? (
                <>
                  <LoaderCircle className="size-4 animate-spin" />
                  Activating…
                </>
              ) : (
                "Activate account"
              )}
            </button>

            <div className="pt-2 text-center text-xs text-[#64748B]">
              <Link
                href="/login"
                className="inline-flex items-center gap-1 font-semibold text-[#093566] hover:underline"
              >
                <ArrowLeft className="size-3.5" />
                Back to Sign in
              </Link>
            </div>
          </form>
        )}
      </div>
    </AuthShell>
  );
}

export function AcceptInvitationPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-slate-500">Loading invitation…</div>}>
      <AcceptInvitationInner />
    </Suspense>
  );
}
