/**
 * Session-aware API client provider.
 *
 * Keeps a single `ApiClient` instance whose token provider reads from the auth store, so every
 * service module shares one client, one timeout policy and one unauthorized handler.
 */

"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { ApiClient } from "@/lib/api-client";
import { config } from "@/config/runtime";
import { useAuth } from "@/store/auth-store";

interface NgelpApiContextValue {
  client: ApiClient;
  /** True when the backend has never been reachable; the UI falls back to fixtures in dev only. */
  backendConfigured: boolean;
}

const NgelpApiContext = createContext<NgelpApiContextValue | null>(null);

export function NgelpApiProvider({ children }: { children: ReactNode }) {
  const { session, isAuthenticated, logout } = useAuth();
  const [backendConfigured, setBackendConfigured] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch(`${config.apiBaseUrl}/health`, { cache: "no-store" })
      .then((res) => {
        if (!cancelled) setBackendConfigured(res.ok);
      })
      .catch(() => {
        if (!cancelled) setBackendConfigured(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const client = useMemo(
    () =>
      new ApiClient({
        getToken: () => session?.token ?? null,
        onUnauthorized: () => {
          // An expired or invalid session must never leave a stale screen looking authorised.
          if (isAuthenticated) {
            logout();
          }
        },
      }),
    [session?.token, isAuthenticated, logout],
  );

  const value = useMemo(() => ({ client, backendConfigured }), [client, backendConfigured]);
  return <NgelpApiContext.Provider value={value}>{children}</NgelpApiContext.Provider>;
}

export function useNgelpApi(): NgelpApiContextValue {
  const value = useContext(NgelpApiContext);
  if (!value) {
    throw new Error("useNgelpApi must be used inside NgelpApiProvider.");
  }
  return value;
}