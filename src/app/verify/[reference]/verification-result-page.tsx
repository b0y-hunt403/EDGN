"use client";

/**
 * Public verification result for a specific reference, read from the privacy-safe public projection
 * of the NGELP API. Rendering lives in a client component so the server component page can await
 * route parameters.
 */

import { useCallback, useEffect, useState } from "react";

import { ApiClient, ApiClientError } from "@/lib/api-client";
import { config } from "@/config/runtime";
import { verificationApi } from "@/services/ngelp-api";
import type { PublicVerificationDto } from "@/types/api";

const client = new ApiClient({ baseUrl: config.apiBaseUrl, anonymous: true });

export function VerificationResultPage({ reference }: { reference: string }) {
  const [result, setResult] = useState<PublicVerificationDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setResult(await verificationApi.verify(client, reference));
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

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50">
        <p className="text-sm text-slate-600">Checking the NGELP registry…</p>
      </main>
    );
  }

  if (error) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-md rounded-xl border border-red-200 bg-white p-6">
          <h1 className="text-base font-semibold text-slate-900">Verification unavailable</h1>
          <p className="mt-2 text-sm text-slate-600">{error}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
          >
            Try again
          </button>
        </div>
      </main>
    );
  }

  const found = result?.found ?? false;
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-16">
      <div className="mx-auto w-full max-w-2xl">
        <h1 className="text-2xl font-semibold text-slate-900">
          {found ? result?.reference : "No guarantee found"}
        </h1>
        {found ? (
          <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <span className="inline-block rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
              {result?.status}
            </span>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <Row label="Guarantee type" value={result?.guaranteeType} />
              <Row label="Issuer" value={result?.issuerName} />
              <Row label="Applicant" value={result?.applicantName} />
              <Row label="Beneficiary" value={result?.beneficiaryName} />
              <Row label="Issue date" value={result?.issueDate} />
              <Row label="Expiry date" value={result?.expiryDate} />
              <Row label="Amount" value={result?.amount ?? "Not publicly disclosed"} />
              <Row
                label="Signature"
                value={result?.signatureVerified ? "Validated" : (result?.signatureStatus ?? "Not validated")}
              />
            </dl>
            <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">{result?.message}</p>
          </section>
        ) : (
          <p className="mt-4 text-sm text-slate-600">{result?.message}</p>
        )}
      </div>
    </main>
  );
}

function Row({ label, value }: { label: string; value?: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm text-slate-900">{value ?? "—"}</dd>
    </div>
  );
}