"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Landmark,
  Search,
  ShieldCheck,
} from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";
import { Card } from "@/components/ui/card";
import { buttonStyles } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { QrMark } from "@/components/shared/qr-mark";
import { LoadingState } from "@/components/shared/states";
import { DetailGrid } from "@/components/shared/detail-grid";
import { guaranteeService } from "@/services/guarantee.service";
import { formatMoney } from "@/lib/utils";
import type { Guarantee } from "@/types";

export function VerifyResult({ reference }: { reference: string }) {
  const [result, setResult] = useState<Guarantee | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkedAt, setCheckedAt] = useState("—");

  useEffect(() => {
    let active = true;
    setLoading(true);
    guaranteeService
      .verify([], decodeURIComponent(reference))
      .then((guarantee) => {
        if (active) {
          setResult(guarantee);
          setCheckedAt(
            new Date().toLocaleString("en-GB", {
              day: "2-digit",
              month: "short",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            }) + " EAT",
          );
        }
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [reference]);

  return (
    <AuthShell maxWidth="max-w-[1160px]">
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <Link
            href="/verify"
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#475569] hover:text-[#093566]"
          >
            <ArrowLeft className="size-3.5" />
            Verify another guarantee
          </Link>
        </div>

        {loading ? (
          <div className="bg-white p-10 shadow-[0_20px_50px_-24px_rgba(15,23,42,0.18)]">
            <LoadingState label="Checking registry and document integrity…" full />
          </div>
        ) : result ? (
          <>
            <div className="overflow-hidden bg-white shadow-[0_20px_50px_-24px_rgba(15,23,42,0.18)]">
              <div className="border-b border-emerald-200 bg-emerald-50 px-6 py-6 sm:px-10">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                    <CheckCircle2 className="size-6" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-emerald-700">
                      Authentic NGELP registry record
                    </p>
                    <h1 className="mt-1 text-xl font-semibold text-slate-950">
                      Guarantee verified successfully
                    </h1>
                    <p className="mt-1.5 font-mono text-xs text-slate-500">
                      {result.verificationReference}
                    </p>
                  </div>
                  <StatusBadge status={result.status} />
                </div>
              </div>

              <div className="grid lg:grid-cols-[minmax(0,1fr)_270px]">
                <div className="p-6 sm:p-10">
                  <div className="mb-6 bg-emerald-50 p-4">
                    <div className="flex gap-3">
                      <ShieldCheck className="mt-0.5 size-5 shrink-0 text-emerald-700" />
                      <div>
                        <p className="text-sm font-semibold text-emerald-900">
                          Signature and document integrity confirmed
                        </p>
                        <p className="mt-1 text-xs leading-5 text-emerald-700">
                          The public reference points to the current signed registry version.
                        </p>
                      </div>
                    </div>
                  </div>
                  <DetailGrid
                    columns={2}
                    items={[
                      { label: "Guarantee ID", value: result.reference },
                      { label: "Current status", value: <StatusBadge status={result.status} /> },
                      { label: "Issuing bank", value: result.bank },
                      { label: "Guarantee type", value: result.type },
                      {
                        label: "Amount",
                        value: result.publicVisibleAmount
                          ? formatMoney(result.amount)
                          : "Protected by disclosure policy",
                      },
                      { label: "Issue date", value: result.issueDate },
                      { label: "Expiry date", value: result.expiryDate },
                      { label: "Registry version", value: "Version " + result.version },
                    ]}
                  />
                  <div className="mt-7 border-t border-slate-100 pt-5">
                    <div className="flex items-start gap-3">
                      <Clock3 className="mt-0.5 size-4 text-slate-400" />
                      <div>
                        <p className="text-xs font-semibold text-slate-700">
                          Verification timestamp
                        </p>
                        <p className="mt-1 text-xs text-slate-500">{checkedAt}</p>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col items-center justify-center border-t border-slate-200 bg-slate-50 p-6 text-center lg:border-l lg:border-t-0">
                  <QrMark size={170} />
                  <p className="mt-4 text-xs font-semibold text-slate-800">
                    NGELP verification mark
                  </p>
                  <p className="mt-1 text-[11px] leading-5 text-slate-500">
                    Re-scan at any time to retrieve the current status.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              {[
                ["Issuing institution", result.bank, Landmark],
                ["Validity", result.issueDate + " — " + result.expiryDate, CalendarDays],
                ["Integrity", "Signed version unchanged", ShieldCheck],
              ].map(([label, value, Icon]) => {
                const IconComponent = Icon as typeof Landmark;
                return (
                  <Card key={String(label)} className="border-0 p-4 shadow-sm">
                    <IconComponent className="size-4 text-[#093566]" />
                    <p className="mt-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {String(label)}
                    </p>
                    <p className="mt-1 text-xs font-semibold leading-5 text-slate-800">
                      {String(value)}
                    </p>
                  </Card>
                );
              })}
            </div>
          </>
        ) : (
          <div className="bg-white px-6 py-12 text-center shadow-[0_20px_50px_-24px_rgba(15,23,42,0.18)]">
            <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-rose-50 text-rose-700">
              <AlertTriangle className="size-7" />
            </div>
            <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.12em] text-rose-700">
              No registry match
            </p>
            <h1 className="mt-2 text-xl font-semibold text-slate-950">
              This verification reference was not found
            </h1>
            <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-slate-500">
              Check every character against the signed document. A missing record requires
              confirmation with the named issuing bank.
            </p>
            <div className="mx-auto mt-4 max-w-md bg-slate-50 p-3 font-mono text-xs text-slate-600">
              {decodeURIComponent(reference)}
            </div>
            <div className="mt-6 flex justify-center">
              <Link href="/verify" className={buttonStyles("primary")}>
                <Search className="size-4" />
                Try another reference
              </Link>
            </div>
          </div>
        )}
      </div>
    </AuthShell>
  );
}
