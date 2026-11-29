"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { useAuth } from "@/store/auth-store";
import { authService } from "@/services/auth.service";

/**
 * OIDC authorization-code callback. Exchanges the authorization code for tokens using PKCE and
 * routes the user to the portal home for their roles.
 */
export default function AuthCallbackPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { completeCallback } = useAuth();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const code = searchParams.get("code");
    const state = searchParams.get("state");
    const providerError = searchParams.get("error");
    if (providerError) {
      setError(
        `The identity provider rejected the sign-in (${providerError}). Please try again or contact your administrator.`,
      );
      return;
    }
    if (!code || !state) {
      setError("The sign-in response was incomplete. Please start again.");
      return;
    }
    completeCallback(code, state)
      .then((user) => {
        router.replace(portalFor(user.roleId));
      })
      .catch((cause: Error) => setError(cause.message));
  }, [completeCallback, router, searchParams]);

  if (error) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-md rounded-xl border border-red-200 bg-white p-6 shadow-sm">
          <h1 className="text-lg font-semibold text-slate-900">Sign-in failed</h1>
          <p className="mt-2 text-sm text-slate-600">{error}</p>
          <button
            type="button"
            onClick={() => router.replace("/login")}
            className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
          >
            Back to sign in
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50">
      <p className="text-sm text-slate-600">Completing sign-in…</p>
    </main>
  );
}

function portalFor(roleId: string): string {
  switch (roleId) {
    case "beneficiary":
      return "/beneficiary";
    case "bank-admin":
    case "bank-maker":
    case "bank-checker":
    case "bank-approver":
      return "/bank";
    case "super-admin":
      return "/admin";
    default:
      return "/applicant";
  }
}