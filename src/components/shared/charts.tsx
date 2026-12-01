"use client";

import Link from "next/link";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { cn } from "@/lib/utils";

export interface TrendPoint {
  label: string;
  current: number;
  previous?: number;
}

export function TrendAreaChart({
  data,
  currentLabel = "This period",
  previousLabel = "Last period",
  valueFormatter = (value: number) => value.toLocaleString(),
  height = 200,
}: {
  data: TrendPoint[];
  currentLabel?: string;
  previousLabel?: string;
  valueFormatter?: (value: number) => string;
  height?: number;
}) {
  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 8, left: -16, bottom: 0 }}>
          <defs>
            <linearGradient id="ngelpBlueFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#093566" stopOpacity={0.18} />
              <stop offset="100%" stopColor="#093566" stopOpacity={0.0} />
            </linearGradient>
          </defs>
          <CartesianGrid
            strokeDasharray="3 3"
            vertical={false}
            stroke="#F2F4F7"
          />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#98A2B3", fontSize: 11 }}
            dy={6}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#98A2B3", fontSize: 11 }}
            tickFormatter={(val: number) =>
              val >= 1000 ? `${Math.round(val / 100) / 10}K` : String(val)
            }
          />
          <Tooltip
            cursor={{ stroke: "#CBD5E1", strokeDasharray: "3 3" }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              const current = payload.find((p) => p.dataKey === "current")?.value as
                | number
                | undefined;
              const previous = payload.find((p) => p.dataKey === "previous")?.value as
                | number
                | undefined;
              return (
                <div className="rounded-xl border border-[#EAECF0] bg-white px-3.5 py-2.5 shadow-lg">
                  <p className="text-[11px] font-medium text-[#667085]">{label}</p>
                  {current !== undefined ? (
                    <div className="mt-1.5 flex items-center gap-2 text-xs">
                      <span className="h-0.5 w-3 rounded-full bg-[#093566]" />
                      <span className="font-semibold text-[#101828] tabular-nums">
                        {valueFormatter(current)}
                      </span>
                      <span className="text-[#98A2B3]">{currentLabel}</span>
                    </div>
                  ) : null}
                  {previous !== undefined ? (
                    <div className="mt-1 flex items-center gap-2 text-xs">
                      <span className="h-0.5 w-3 border-b border-dashed border-[#CBD5E1]" />
                      <span className="font-medium text-[#475467] tabular-nums">
                        {valueFormatter(previous)}
                      </span>
                      <span className="text-[#98A2B3]">{previousLabel}</span>
                    </div>
                  ) : null}
                </div>
              );
            }}
          />
          {data.some((d) => d.previous !== undefined) ? (
            <Area
              type="monotone"
              dataKey="previous"
              stroke="#CBD5E1"
              strokeWidth={1.75}
              strokeDasharray="4 4"
              fill="none"
              dot={false}
              activeDot={{ r: 3, fill: "#94A3B8", stroke: "#fff", strokeWidth: 2 }}
            />
          ) : null}
          <Area
            type="monotone"
            dataKey="current"
            stroke="#093566"
            strokeWidth={2}
            fill="url(#ngelpBlueFill)"
            dot={false}
            activeDot={{ r: 4, fill: "#093566", stroke: "#fff", strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function HighlightBarChart({
  data,
  valueFormatter = (v: number) => v.toLocaleString(),
}: {
  data: { label: string; value: number }[];
  valueFormatter?: (value: number) => string;
}) {
  const max = Math.max(...data.map((item) => item.value), 1);
  const peakIndex = data.reduce(
    (best, item, idx) => (item.value > (data[best]?.value ?? -1) ? idx : best),
    0,
  );

  return (
    <div className="flex h-44 items-end gap-2.5 pt-6">
      {data.map((item, idx) => {
        const isPeak = idx === peakIndex;
        const pct = Math.max(18, Math.round((item.value / max) * 100));
        return (
          <div key={item.label} className="flex min-w-0 flex-1 flex-col items-center">
            <div className="relative flex h-32 w-full items-end justify-center">
              <div
                className={cn(
                  "group relative w-full max-w-[34px] rounded-[10px] transition-all duration-300",
                  isPeak
                    ? "bg-gradient-to-b from-[#0E447E] to-[#093566]"
                    : "bg-[#ECEEF2] hover:bg-[#DDE3EC]",
                )}
                style={{ height: `${pct}%` }}
              >
                <span
                  className={cn(
                    "absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap text-[11px] font-semibold tabular-nums",
                    isPeak
                      ? "text-[#101828]"
                      : "hidden rounded bg-[#101828] px-1.5 py-0.5 text-[10px] text-white group-hover:block",
                  )}
                >
                  {valueFormatter(item.value)}
                </span>
              </div>
            </div>
            <span
              className={cn(
                "mt-2.5 truncate text-[11px]",
                isPeak ? "font-semibold text-[#101828]" : "font-medium text-[#98A2B3]",
              )}
            >
              {item.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function SegmentedGauge({
  percentage,
  subtitle,
  actionLabel,
  actionHref,
}: {
  percentage: number;
  subtitle?: string;
  actionLabel?: string;
  actionHref?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percentage)));
  const totalTicks = 28;
  const activeTicks = Math.round((clamped / 100) * totalTicks);
  const cx = 110;
  const cy = 104;
  const rInner = 74;
  const rOuter = 94;

  const ticks = Array.from({ length: totalTicks }, (_, i) => {
    const angle = Math.PI + (i / (totalTicks - 1)) * Math.PI;
    const x1 = cx + rInner * Math.cos(angle);
    const y1 = cy + rInner * Math.sin(angle);
    const x2 = cx + rOuter * Math.cos(angle);
    const y2 = cy + rOuter * Math.sin(angle);
    return { x1, y1, x2, y2, active: i < activeTicks };
  });

  return (
    <div className="flex flex-col items-center">
      <div className="relative w-full max-w-[220px]">
        <svg viewBox="0 0 220 120" className="w-full overflow-visible">
          {ticks.map((tick, idx) => (
            <line
              key={idx}
              x1={tick.x1}
              y1={tick.y1}
              x2={tick.x2}
              y2={tick.y2}
              stroke={tick.active ? "#22C55E" : "#E5E7EB"}
              strokeWidth="4.5"
              strokeLinecap="round"
            />
          ))}
        </svg>
        <div className=" -mt-12 text-center">
          <p className="text-[30px] font-semibold leading-none tracking-[-0.03em] text-[#101828] tabular-nums">
            {clamped}%
          </p>
          {subtitle ? (
            <p className="mt-1.5 text-[11.5px] text-[#667085]">{subtitle}</p>
          ) : null}
        </div>      </div>
      {actionLabel && actionHref ? (
        <Link
          href={actionHref}
          className="mt-4 inline-flex h-8 items-center justify-center rounded-lg border border-[#EAECF0] bg-white px-3.5 text-[12px] font-medium text-[#344054] transition hover:border-[#D0D5DD] hover:bg-[#F9FAFB]"
        >
          {actionLabel}
        </Link>
      ) : null}
    </div>
  );
}

export function BarChart({
  data,
  valueFormatter,
  className,
}: {
  data: { label: string; value: number; display?: string }[];
  valueFormatter?: (value: number) => string;
  className?: string;
}) {
  const max = Math.max(...data.map((item) => item.value), 1);
  return (
    <div className={cn("space-y-4", className)}>
      {data.map((item) => (
        <div key={item.label}>
          <div className="mb-1.5 flex items-center justify-between gap-4 text-xs">
            <span className="font-medium text-[#344054]">{item.label}</span>
            <span className="font-medium text-[#667085] tabular-nums">
              {item.display ?? valueFormatter?.(item.value) ?? item.value}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[#F2F4F7]">
            <div
              className="h-full rounded-full bg-[#093566] transition-all duration-700"
              style={{ width: Math.max(5, (item.value / max) * 100) + "%" }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

export function VerticalBars({
  data,
}: {
  data: { label: string; value: number }[];
}) {
  return <HighlightBarChart data={data} />;
}

export function DonutChart({
  data,
  centerLabel,
  centerValue,
}: {
  data: { label: string; value: number; color: string }[];
  centerLabel: string;
  centerValue: string;
}) {
  let cursor = 0;
  const stops = data
    .map((item) => {
      const start = cursor;
      cursor += item.value;
      return item.color + " " + start + "% " + cursor + "%";
    })
    .join(", ");

  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row sm:justify-center">
      <div
        className="relative size-36 shrink-0 rounded-full"
        style={{ background: "conic-gradient(" + stops + ")" }}
      >
        <div className="absolute inset-[18px] flex flex-col items-center justify-center rounded-full bg-white">
          <span className="text-xl font-semibold text-[#101828]">{centerValue}</span>
          <span className="text-[10px] uppercase tracking-wider text-[#667085]">
            {centerLabel}
          </span>
        </div>
      </div>
      <div className="grid gap-2.5">
        {data.map((item) => (
          <div key={item.label} className="flex items-center gap-2.5 text-xs">
            <span
              className="size-2.5 rounded-sm"
              style={{ backgroundColor: item.color }}
            />
            <span className="min-w-28 text-[#475467]">{item.label}</span>
            <span className="font-semibold text-[#101828]">{item.value}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}
