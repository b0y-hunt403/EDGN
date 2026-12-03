"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ApiClientError } from "@/lib/api-client";

export interface AsyncState<T> {
  data: T | undefined;
  loading: boolean;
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
  }, [...deps, nonce, enabled]);

  const reload = useCallback(() => setNonce((value) => value + 1), []);

  return useMemo(
    () => ({ data, loading, initialLoading, error, reload, setData }),
    [data, loading, initialLoading, error, reload],
  );
}

export function useIdempotencyKey(prefix: string): () => string {
  return useCallback(() => {
    const random =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    return `${prefix}-${random}`;
  }, [prefix]);
}