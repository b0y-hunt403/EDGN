import {
  AlertTriangle,
  Check,
  Clock3,
  Info,
  ShieldCheck,
  X,
} from "lucide-react";
import { cn, humanizeStatus } from "@/lib/utils";

type Tone = "success" | "warning" | "danger" | "info" | "neutral" | "judicial";

function toneForStatus(status: string): Tone {
  const value = status.toUpperCase();
  if (
    [
      "ACTIVE",
      "VERIFIED",
      "HEALTHY",
      "SUCCESS",
      "ISSUED",
      "ISSUER_APPROVED",
      "ISSUER_CONFIRMED",
      "REGISTERED",
      "DELIVERED",
      "RECEIPT_ACKNOWLEDGED",
      "TERMS_ACCEPTED",
      "VALIDATED",
      "SIGNED",
      "PUBLISHED",
      "ENABLED",
      "PAID",
      "RESERVED",
      "APPROVED",
    ].some((term) => value.includes(term)) &&
    !value.includes("PENDING") &&
    !value.includes("NOT_")
  )
    return "success";
  if (
    [
      "PENDING",
      "REVIEW",
      "EXPIRING",
      "RETRY",
      "WARNING",
      "MAINTENANCE",
      "DRAFT",
      "INVITED",
      "MONITORING",
      "RETURNED",
      "MORE_INFORMATION",
      "NOT_CONFIGURED",
    ].some((term) => value.includes(term))
  )
    return "warning";
  if (
    ["REJECTED", "FAILED", "DENIED", "DEGRADED", "DISABLED", "QUARANTINED", "EXCEPTION", "WITHDRAWN", "CANCELLED", "EXPIRED"].some((term) =>
      value.includes(term),
    )
  )
    return "danger";
  if (
    ["COURT", "DISPUTED", "JUDICIAL", "CONTROLLED"].some((term) =>
      value.includes(term),
    )
  )
    return "judicial";
  if (["SUBMITTED", "ROUTED", "ACKNOWLEDGED", "UNDER_REVIEW", "IN_REVIEW"].some((term) => value.includes(term)))
    return "info";
  return "neutral";
}

const styles: Record<Tone, string> = {
  success: "border-emerald-200 bg-emerald-50 text-emerald-800",
  warning: "border-amber-200 bg-amber-50 text-amber-800",
  danger: "border-rose-200 bg-rose-50 text-rose-800",
  info: "border-[#C7D9EC] bg-[#EEF4FA] text-[#093566]",
  neutral: "border-slate-200 bg-slate-50 text-slate-700",
  judicial: "border-slate-300 bg-slate-100 text-slate-800",
};

function ToneIcon({ tone }: { tone: Tone }) {
  if (tone === "success") return <Check className="size-3" />;
  if (tone === "warning") return <Clock3 className="size-3" />;
  if (tone === "danger") return <X className="size-3" />;
  if (tone === "judicial") return <ShieldCheck className="size-3" />;
  if (tone === "info") return <Info className="size-3" />;
  return <AlertTriangle className="size-3" />;
}

export function StatusBadge({
  status,
  label,
  className,
}: {
  status: string;
  label?: string;
  className?: string;
}) {
  const tone = toneForStatus(status);
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-semibold",
        styles[tone],
        className,
      )}
    >
      <ToneIcon tone={tone} />
      {label ?? humanizeStatus(status)}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: string }) {
  const stylesByPriority = {
    Urgent: "border-rose-200 bg-rose-50 text-rose-700",
    High: "border-amber-200 bg-amber-50 text-amber-700",
    Normal: "border-slate-200 bg-white text-slate-600",
  };
  return (
    <span
      className={cn(
        "inline-flex rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em]",
        stylesByPriority[
          priority as keyof typeof stylesByPriority
        ] ?? stylesByPriority.Normal,
      )}
    >
      {priority}
    </span>
  );
}
