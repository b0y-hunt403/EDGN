"use client";

/**
 * Guarantee registry list, served by the NGELP API.
 *
 * Results are always institution-scoped on the server: the caller cannot widen the result set by
 * passing another institution identifier. Loading, empty, error and success states are explicit and
 * a denied permission is reported as a denial rather than as a generic failure.
 */

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, RefreshCw } from "lucide-react";

import { useNgelpApi } from "@/lib/ngelp-api-context";
import { useAsyncData } from "@/lib/use-async-data";
import { ApiClientError } from "@/lib/api-client";
import { guaranteeApi } from "@/services/ngelp-api";
import { Select } from "@/components/ui/form-controls";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import type { GuaranteeStatus, GuaranteeSummaryDto } from "@/types/api";

const STATUSES: Array<GuaranteeStatus | "ALL"> = [
  "ALL",
  "ISSUED",
  "ACTIVE",
  "AMENDED",
  "EXTENDED",
  "UNDER_CLAIM",
  "RELEASE_REQUESTED",
  "RELEASED",
  "EXPIRED",
  "DISCHARGED",
  "QUARANTINED",
];

export function GuaranteeRegistryList({ role }: { role?: "issuer" | "applicant" | "beneficiary" }) {
  const { client } = useNgelpApi();
  const [status, setStatus] = useState<GuaranteeStatus | "ALL">("ALL");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);

  const loader = useCallback(
    () =>
      guaranteeApi.list(client, {
        status: status === "ALL" ? undefined : status,
        search: search.trim() || undefined,
        role,
        page,
        size: 20,
      }),
    [client, status, search, page, role],
  );

  const state = useAsyncData(loader, [status, search, page, role]);
  const rows = useMemo(() => state.data?.content ?? [], [state.data]);
  const totalPages = state.data?.totalPages ?? 0;

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as GuaranteeStatus | "ALL");
              setPage(0);
            }}
            aria-label="Filter by status"
            className="h-9 w-auto min-w-40 rounded-lg border-slate-300 bg-white px-2.5 text-sm"
          >
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {value === "ALL" ? "All statuses" : value.replace(/_/g, " ")}
              </option>
            ))}
          </Select>
          <input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(0);
            }}
            placeholder="Search reference, applicant or contract"
            aria-label="Search guarantees"
            className="h-9 w-full rounded-lg border border-slate-300 px-3 text-sm sm:w-80"
          />
        </div>
        <button
          type="button"
          onClick={state.reload}
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm"
        >
          <RefreshCw className="size-4" />
          Refresh
        </button>
      </div>

      {state.initialLoading ? <LoadingState label="Loading guarantees…" /> : null}

      {state.error ? (
        state.error instanceof ApiClientError && state.error.isForbidden ? (
          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <div>
              <p className="font-medium">Access denied</p>
              <p className="mt-1">
                {state.error.message} If you believe this is incorrect, contact your institution
                administrator{state.error.correlationId ? ` (reference ${state.error.correlationId})` : ""}.
              </p>
            </div>
          </div>
        ) : (
          <ErrorState
            description={state.error.message}
            onRetry={state.error instanceof ApiClientError && !state.error.retryable ? undefined : state.reload}
          />
        )
      ) : null}

      {!state.initialLoading && !state.error && rows.length === 0 ? (
        <EmptyState
          title="No guarantees match"
          description="No guarantees are visible for your institution with the current filters."
        />
      ) : null}

      {rows.length > 0 ? (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Applicant</th>
                <th className="px-4 py-3">Beneficiary</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3">Expiry</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((guarantee) => (
                <GuaranteeRow key={guarantee.id} guarantee={guarantee} />
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {totalPages > 1 ? (
        <div className="flex items-center justify-between text-sm text-slate-600">
          <span>
            Page {state.data ? state.data.page + 1 : 0} of {totalPages} · {state.data?.totalElements ?? 0}{" "}
            guarantees
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page === 0}
              onClick={() => setPage((value) => Math.max(0, value - 1))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page + 1 >= totalPages}
              onClick={() => setPage((value) => value + 1)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function GuaranteeRow({ guarantee }: { guarantee: GuaranteeSummaryDto }) {
  return (
    <tr className="hover:bg-slate-50">
      <td className="px-4 py-3">
        <Link
          href={`/guarantees/${guarantee.id}`}
          className="font-medium text-[#093566] hover:underline"
        >
          {guarantee.reference}
        </Link>
      </td>
      <td className="px-4 py-3 text-slate-700">{guarantee.guaranteeType}</td>
      <td className="px-4 py-3 text-slate-700">{guarantee.applicantName}</td>
      <td className="px-4 py-3 text-slate-700">{guarantee.beneficiaryName}</td>
      <td className="px-4 py-3 text-right font-medium text-slate-900">
        {Number(guarantee.amount).toLocaleString()} {guarantee.currency}
      </td>
      <td className="px-4 py-3 text-slate-700">
        {guarantee.expiryDate}
        {guarantee.daysToExpiry <= 30 && guarantee.daysToExpiry >= 0 ? (
          <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-800">
            {guarantee.daysToExpiry}d
          </span>
        ) : null}
      </td>
      <td className="px-4 py-3">
        <StatusBadge status={guarantee.status} />
      </td>
    </tr>
  );
}