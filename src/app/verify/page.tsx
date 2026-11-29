"use client";

/**
 * Public guarantee verification against the NGELP API.
 *
 * Privacy-safe by contract: the endpoint returns only the approved disclosure set and never
 * exposes confidential banking or customer information (SRS 4.7, 7.5).
 */

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";

import { ApiClientError } from "@/lib/api-client";
import { config } from "@/config/runtime";
import { verificationApi } from "@/services/ngelp-api";
import { ApiClient } from "@/lib/api-client";
import type { PublicVerificationDto } from "@/types/api";

const client = new ApiClient({ baseUrl: config.apiBaseUrl });

export default function VerifyPage() {
  const router = useRouter();
  const [reference, setReference] = useState("");
  const [result, setResult] = useState<PublicVerificationDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runVerification = useCallback(async () => {
    const trimmed = reference.trim();
    if (!trimmed) {
      setError("Enter a guarantee reference or verification code.");
      return;
    }
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const response = await verificationApi.verify(client, trimmed);
      setResult(response);
    } catch (cause) {
      setError(
        cause instanceof ApiClientError
          ? cause.displayMessage
          : "Verification could not be completed. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }, [reference]);

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-16">
      <div className="mx-auto w-full max-w-2xl">
        <h1 className="text-2xl font-semibold text-slate-900">Verify a guarantee</h1>
        <p className="mt-2 text-sm text-slate-600">
          Enter the NGELP registry reference or the verification code printed on the instrument. This
          check confirms the registry record only; it does not constitute legal acceptance of the
          instrument terms.
        </p>

        <form
          className="mt-6 flex flex-col gap-3 sm:flex-row"
          onSubmit={(event) => {
            event.preventDefault();
            void runVerification();
          }}
        >
          <input
            value={reference}
            onChange={(event) => setReference(event.target.value)}
            placeholder="NGE-GT-2026-000001"
            aria-label="Guarantee reference or verification code"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
          >
            {loading ? "Verifying…" : "Verify authenticity"}
          </button>
        </form>

        {error ? (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        ) : null}

        {result ? <VerificationResult result={result} /> : null}

        <p className="mt-8 text-xs text-slate-500">
          Confident that a result is wrong?{" "}
          <button type="button" className="underline" onClick={() => router.push("/help")}>
            Contact the issuing institution
          </button>{" "}
          or your platform operator.
        </p>
      </div>
    </main>
  );
}

function VerificationResult({ result }: { result: PublicVerificationDto }) {
  if (!result.found) {
    return (
      <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4">
        <p className="text-sm font-medium text-amber-900">No guarantee found</p>
        <p className="mt-1 text-sm text-amber-800">{result.message}</p>
      </div>
    );
  }

  return (
    <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-slate-900">{result.reference}</h2>
        <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
          {result.status}
        </span>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <Field label="Guarantee type" value={result.guaranteeType} />
        <Field label="Issuer" value={result.issuerName} />
        <Field label="Applicant" value={result.applicantName} />
        <Field label="Beneficiary" value={result.beneficiaryName} />
        <Field label="Issue date" value={result.issueDate} />
        <Field label="Expiry date" value={result.expiryDate} />
        <Field label="Amount" value={result.amount ?? "Not publicly disclosed"} />
        <Field
          label="Signature"
          value={result.signatureVerified ? "Validated" : (result.signatureStatus ?? "Not validated")}
        />
      </dl>
      <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">{result.message}</p>
    </section>
  );
}

function Field({ label, value }: { label: string; value?: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm text-slate-900">{value ?? "—"}</dd>
    </div>
  );
}