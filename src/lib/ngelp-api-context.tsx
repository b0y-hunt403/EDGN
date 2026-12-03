"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { ApiClient } from "@/lib/api-client";
import { config } from "@/config/runtime";
import { useAuth } from "@/store/auth-store";

interface NgelpApiContextValue {
  client: ApiClient;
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