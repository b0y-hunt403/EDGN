"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Calendar, ChevronDown, MoreHorizontal } from "lucide-react";
import { Card } from "@/components/ui/card";
import {
  HighlightBarChart,
  SegmentedGauge,
  TrendAreaChart,
  type TrendPoint,
} from "@/components/shared/charts";
import { cn } from "@/lib/utils";

export interface BreakdownSegment {
  label: string;
  value: string;
  color: string;
  href?: string;
}

export function DashboardToolbar({
  title,
  subtitle,
  periodLabel = "Last 30 days",
  dateRange,
  secondaryAction,
  primaryAction,
}: {
  title: string;
  subtitle?: string;
  periodLabel?: string;
  dateRange?: string;
  secondaryAction?: ReactNode;
  primaryAction?: ReactNode;
}) {
  const rangeText =
    dateRange ??
    new Date().toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });

  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#101828] sm:text-[24px]">
          {title}
        </h1>
        {subtitle ? (
          <p className="mt-0.5 truncate text-[12.5px] text-[#667085]">{subtitle}</p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex h-9 items-center divide-x divide-[#EAECF0] rounded-lg border border-[#EAECF0] bg-white text-[12.5px] font-medium text-[#344054]">
          <span className="inline-flex items-center gap-1.5 px-3">
            <Calendar className="size-3.5 text-[#667085]" />
            <span>{rangeText}</span>
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 text-[#475467]">
            <span>{periodLabel}</span>
            <ChevronDown className="size-3.5 text-[#98A2B3]" />
          </span>
        </div>
        {secondaryAction}
        {primaryAction}
      </div>
    </div>
  );
}

export function AnalyticsHeroCard({
  title,
  heroValue,
  delta,
  deltaPositive = true,
  deltaLabel = "vs. last period",
  trendData,
  currentLabel,
  previousLabel,
  valueFormatter,
  breakdownTitle,
  segments,
  moreHref,
}: {
  title: string;
  heroValue: string;
  delta?: string;
  deltaPositive?: boolean;
  deltaLabel?: string;
  trendData: TrendPoint[];
  currentLabel?: string;
  previousLabel?: string;
  valueFormatter?: (value: number) => string;
  breakdownTitle: string;
  segments: BreakdownSegment[];
  moreHref?: string;
}) {
  return (
    <Card className="flex flex-col justify-between p-5 sm:p-6">
      <div className="grid gap-5 lg:grid-cols-[200px_minmax(0,1fr)] lg:items-start">
        <div>
          <p className="text-[14px] font-semibold text-[#101828]">{title}</p>
          <p className="mt-5 text-[28px] font-semibold leading-none tracking-[-0.03em] text-[#101828] tabular-nums sm:text-[32px]">
            {heroValue}
          </p>
          {delta ? (
            <div className="mt-3 flex items-center gap-2">
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
                  deltaPositive
                    ? "bg-[#ECFDF3] text-[#027A48]"
                    : "bg-[#FEF3F2] text-[#B42318]",
                )}
              >
                <span aria-hidden="true" className="text-[9px]">
                  {deltaPositive ? "▲" : "▼"}
                </span>
                {delta}
              </span>
              <span className="text-[12px] text-[#98A2B3]">{deltaLabel}</span>
            </div>
          ) : null}
        </div>

        <div className="min-w-0">
          <TrendAreaChart
            data={trendData}
            currentLabel={currentLabel}
            previousLabel={previousLabel}
            valueFormatter={valueFormatter}
            height={176}
          />
        </div>
      </div>

      <div className="mt-5 rounded-xl border border-[#F2F4F7] bg-[#FCFCFD] p-4">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-[12.5px] font-semibold text-[#344054]">
            {breakdownTitle}
          </p>
          {moreHref ? (
            <Link
              href={moreHref}
              className="text-[#98A2B3] transition hover:text-[#475467]"
              aria-label={`View ${breakdownTitle}`}
            >
              <MoreHorizontal className="size-4" />
            </Link>
          ) : null}
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          {segments.map((segment) => (
            <div key={segment.label} className="min-w-0">
              <div className="flex items-baseline justify-between gap-2 sm:block">
                <p className="text-[20px] font-semibold tracking-[-0.02em] text-[#101828] tabular-nums">
                  {segment.value}
                </p>
                <p className="mt-0.5 truncate text-[11.5px] text-[#667085]">
                  {segment.label}
                </p>
              </div>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#EAECF0]">
                <div
                  className="h-full rounded-full"
                  style={{ width: "100%", backgroundColor: segment.color }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}

export function ActivityBarCard({
  title,
  data,
  valueFormatter,
  moreHref,
}: {
  title: string;
  data: { label: string; value: number }[];
  valueFormatter?: (value: number) => string;
  moreHref?: string;
}) {
  return (
    <Card className="p-5 sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[14px] font-semibold text-[#101828]">{title}</p>
        {moreHref ? (
          <Link
            href={moreHref}
            className="text-[#98A2B3] transition hover:text-[#475467]"
            aria-label={`View ${title}`}
          >
            <MoreHorizontal className="size-4" />
          </Link>
        ) : (
          <MoreHorizontal className="size-4 text-[#D0D5DD]" />
        )}
      </div>
      <div className="mt-2">
        <HighlightBarChart data={data} valueFormatter={valueFormatter} />
      </div>
    </Card>
  );
}

export function TargetGaugeCard({
  title,
  percentage,
  subtitle,
  actionLabel,
  actionHref,
}: {
  title: string;
  percentage: number;
  subtitle?: string;
  actionLabel?: string;
  actionHref?: string;
}) {
  return (
    <Card className="p-5 sm:p-6">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-[14px] font-semibold text-[#101828]">{title}</p>
        <MoreHorizontal className="size-4 text-[#D0D5DD]" />
      </div>
      <SegmentedGauge
        percentage={percentage}
        subtitle={subtitle}
        actionLabel={actionLabel}
        actionHref={actionHref}
      />
    </Card>
  );
}
