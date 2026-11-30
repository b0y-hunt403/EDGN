import type { LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface MetricCardProps {
  label: string;
  value: React.ReactNode;
  icon: LucideIcon;
  trend?: number;
  trendGood?: "up" | "down" | "neutral";
  hint?: string;
  accent?: "teal" | "navy" | "success" | "warning" | "danger" | "violet";
}

const iconAccents = {
  teal: "text-[#093566]",
  navy: "text-[#093566]",
  success: "text-[#059669]",
  warning: "text-[#D97706]",
  danger: "text-[#DC2626]",
  violet: "text-[#7C3AED]",
};

export function MetricCard({
  label,
  value,
  icon: Icon,
  trend,
  trendGood = "up",
  hint,
  accent = "teal",
}: MetricCardProps) {
  const good =
    trend === undefined
      ? true
      : trendGood === "neutral"
        ? true
        : trend > 0
          ? trendGood === "up"
          : trendGood === "down";
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[13px] font-medium text-[#475467]">{label}</p>
        <Icon className={cn("size-[18px] shrink-0", iconAccents[accent])} />
      </div>
      <div className="mt-2.5 flex flex-wrap items-baseline gap-2.5">
        <span className="text-[26px] font-semibold leading-none tracking-[-0.025em] text-[#101828] tabular-nums">
          {value}
        </span>
        {trend !== undefined && (
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
              good ? "bg-[#ECFDF3] text-[#027A48]" : "bg-[#FEF3F2] text-[#B42318]",
            )}
          >
            <span aria-hidden="true" className="text-[9px]">
              {trend >= 0 ? "▲" : "▼"}
            </span>
            {Math.abs(trend)}%
          </span>
        )}
      </div>
      {hint && <p className="mt-2.5 text-[12px] text-[#98A2B3]">{hint}</p>}
    </Card>
  );
}

export { Card };
