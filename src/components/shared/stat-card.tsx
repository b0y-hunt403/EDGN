import type { LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function StatCard({
  label,
  value,
  change,
  trend = "neutral",
  helper,
  icon: Icon,
  tone = "slate",
}: {
  label: string;
  value: string;
  change?: string;
  trend?: "up" | "down" | "neutral";
  helper?: string;
  icon: LucideIcon;
  tone?: "teal" | "navy" | "amber" | "rose" | "slate" | "violet";
}) {
  const iconColors = {
    teal: "text-[#059669]",
    navy: "text-[#093566]",
    amber: "text-[#D97706]",
    rose: "text-[#DC2626]",
    slate: "text-[#475467]",
    violet: "text-[#7C3AED]",
  };

  return (
    <Card className="min-w-0 p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="truncate text-[13px] font-medium text-[#475467]">{label}</p>
        <Icon className={cn("size-[18px] shrink-0", iconColors[tone])} />
      </div>

      <div className="mt-2.5 flex flex-wrap items-baseline gap-2.5">
        <p className="text-[26px] font-semibold leading-none tracking-[-0.025em] text-[#101828] tabular-nums">
          {value}
        </p>
        {change ? (
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
              trend === "up"
                ? "bg-[#ECFDF3] text-[#027A48]"
                : trend === "down"
                  ? "bg-[#FEF3F2] text-[#B42318]"
                  : "bg-[#F2F4F7] text-[#475467]",
            )}
          >
            {trend === "up" ? (
              <span aria-hidden="true" className="text-[9px]">▲</span>
            ) : trend === "down" ? (
              <span aria-hidden="true" className="text-[9px]">▼</span>
            ) : null}
            {change}
          </span>
        ) : null}
      </div>

      {helper ? (
        <p className="mt-2.5 truncate text-[12px] text-[#98A2B3]">{helper}</p>
      ) : null}
    </Card>
  );
}
