"use client";

/**
 * Data-loading hook for NGELP list and detail screens.
 *
 * Every screen wired to the API gets explicit loading, empty, error and success states, plus a
 * reload action. Errors are surfaced from the typed {@link ApiClientError}, so a denied permission
 * is never rendered as a generic failure.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ApiClientError } from "@/lib/api-client";

export interface AsyncState<T> {
  data: T | undefined;
  loading: boolean;
  /** True only for the first load, so refreshes do not flash the skeleton. */
  initialLoading: boolean;
  error: ApiClientError | Error | undefined;
  reload: () => void;
  setData: (value: T) => void;
}

export function useAsyncData<T>(
  loader: () => Promise<T>,
  deps: unknown[],
  options?: { enabled?: boolean; keepPreviousData?: boolean },
): AsyncState<T> {
  const enabled = options?.enabled ?? true;
  const keepPreviousData = options?.keepPreviousData ?? false;
  const [data, setData] = useState<T | undefined>(undefined);
  const [loading, setLoading] = useState(enabled);
  const [initialLoading, setInitialLoading] = useState(enabled);
  const [error, setError] = useState<ApiClientError | Error | undefined>(undefined);
  const [nonce, setNonce] = useState(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      setInitialLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError(undefined);
    loader()
      .then((result) => {
        if (!active || !mounted.current) return;
        setData(result);
        setInitialLoading(false);
      })
      .catch((cause: unknown) => {
        if (!active || !mounted.current) return;
        if (!keepPreviousData) setData(undefined);
        setError(cause instanceof Error ? cause : new Error("Request failed"));
        setInitialLoading(false);
      })
      .finally(() => {
        if (active && mounted.current) setLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce, enabled]);

  const reload = useCallback(() => setNonce((value) => value + 1), []);

  return useMemo(
    () => ({ data, loading, initialLoading, error, reload, setData }),
    [data, loading, initialLoading, error, reload],
  );
}

/** Stable idempotency key per logical operation, so retries never duplicate a business action. */
export function useIdempotencyKey(prefix: string): () => string {
  return useCallback(() => {
    const random =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    return `${prefix}-${random}`;
  }, [prefix]);
}