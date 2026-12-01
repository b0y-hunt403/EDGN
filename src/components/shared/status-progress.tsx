"use client";

import { AlertTriangle, Check, Clock3, X } from "lucide-react";
import { cn } from "@/lib/utils";

const STAGES = [
  { key: "DRAFT", label: "Draft" },
  { key: "ROUTED", label: "Routed" },
  { key: "MAKER", label: "Maker" },
  { key: "CHECKER", label: "Checker" },
  { key: "APPROVER", label: "Approver" },
  { key: "CONFIRMATION", label: "Confirmation" },
  { key: "REGISTERED", label: "Registered" },
  { key: "DELIVERED", label: "Delivered" },
] as const;

function resolveStageIndex(status: string): {
  index: number;
  outcome: "normal" | "returned" | "exception" | "rejected";
} {
  const s = status.toUpperCase();
  if (["ISSUER_REJECTED", "REJECTED", "WITHDRAWN", "CANCELLED", "EXPIRED_UNISSUED"].includes(s)) {
    return { index: 4, outcome: "rejected" };
  }
  if (s === "REGISTRY_EXCEPTION") {
    return { index: 5, outcome: "exception" };
  }
  if (s === "RETURNED_TO_APPLICANT" || s === "MORE_INFORMATION_REQUIRED") {
    return { index: 2, outcome: "returned" };
  }
  if (s === "RETURNED_TO_MAKER") {
    return { index: 3, outcome: "returned" };
  }
  if (s === "DRAFT") return { index: 0, outcome: "normal" };
  if (["SUBMITTED", "PENDING_ROUTING", "ROUTED_TO_ISSUER", "ISSUER_ACKNOWLEDGED"].includes(s)) {
    return { index: 1, outcome: "normal" };
  }
  if (["PENDING_MAKER", "MAKER_IN_REVIEW", "UNDER_REVIEW"].includes(s)) {
    return { index: 2, outcome: "normal" };
  }
  if (["PENDING_CHECKER", "CHECKER_IN_REVIEW"].includes(s)) {
    return { index: 3, outcome: "normal" };
  }
  if (["PENDING_APPROVER", "APPROVER_IN_REVIEW", "ISSUER_APPROVED"].includes(s)) {
    return { index: 4, outcome: "normal" };
  }
  if (["PENDING_ISSUANCE_CONFIRMATION", "ISSUER_CONFIRMED", "PENDING_REGISTRY_VALIDATION", "APPROVED", "PENDING_SIGNATURE"].includes(s)) {
    return { index: 5, outcome: "normal" };
  }
  if (s === "REGISTERED" || s === "ISSUED") {
    return { index: 6, outcome: "normal" };
  }
  if (["DELIVERED_TO_BENEFICIARY", "CLOSED"].includes(s)) {
    return { index: 7, outcome: "normal" };
  }
  return { index: 1, outcome: "normal" };
}

export function StatusProgress({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  const { index: activeIndex, outcome } = resolveStageIndex(status);
  const completedAll = ["DELIVERED_TO_BENEFICIARY", "CLOSED"].includes(status.toUpperCase());

  return (
    <div className={cn("rounded-xl border border-slate-200 bg-white p-4", className)}>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
        {STAGES.map((stage, idx) => {
          const isComplete = completedAll || idx < activeIndex;
          const isCurrent = !completedAll && idx === activeIndex;
          const isDanger = isCurrent && (outcome === "rejected" || outcome === "exception");
          const isWarn = isCurrent && outcome === "returned";

          return (
            <div
              key={stage.key}
              className={cn(
                "flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs",
                isComplete
                  ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                  : isDanger
                    ? "border-rose-200 bg-rose-50 text-rose-900"
                    : isWarn
                      ? "border-amber-200 bg-amber-50 text-amber-900"
                      : isCurrent
                        ? "border-[#093566] bg-[#EEF4FA] text-[#093566]"
                        : "border-slate-200 bg-slate-50 text-slate-400",
              )}
            >
              <span
                className={cn(
                  "flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold",
                  isComplete
                    ? "bg-emerald-600 text-white"
                    : isDanger
                      ? "bg-rose-600 text-white"
                      : isWarn
                        ? "bg-amber-600 text-white"
                        : isCurrent
                          ? "bg-[#093566] text-white"
                          : "bg-slate-200 text-slate-500",
                )}
              >
                {isComplete ? (
                  <Check className="size-3" />
                ) : isDanger ? (
                  <X className="size-3" />
                ) : isWarn ? (
                  <AlertTriangle className="size-3" />
                ) : isCurrent ? (
                  <Clock3 className="size-3" />
                ) : (
                  idx + 1
                )}
              </span>
              <span className="truncate font-semibold">{stage.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
