"use client";

import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export interface DataColumn<T> {
  key: string;
  header: string;
  className?: string;
  render: (row: T) => ReactNode;
}

export function DataTable<T>({
  rows,
  columns,
  getRowKey,
  onRowClick,
  empty,
  compact = false,
}: {
  rows: T[];
  columns: DataColumn<T>[];
  getRowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  empty?: ReactNode;
  compact?: boolean;
}) {
  if (rows.length === 0) {
    return <>{empty}</>;
  }

  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full min-w-[720px] border-collapse text-left">
        <thead>
          <tr className="border-b border-[#EAECF0] bg-white">
            {columns.map((column) => (
              <th
                key={column.key}
                className={cn(
                  "px-5 py-3 text-[11px] font-medium uppercase tracking-[0.06em] text-[#98A2B3]",
                  column.className,
                )}
              >
                {column.header}
              </th>
            ))}
            {onRowClick ? <th className="w-10 px-3" aria-label="Open" /> : null}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#F2F4F7]">
          {rows.map((row) => (
            <tr
              key={getRowKey(row)}
              className={cn(
                "group bg-white transition hover:bg-[#F9FAFB]",
                onRowClick && "cursor-pointer",
              )}
              onClick={() => onRowClick?.(row)}
              tabIndex={onRowClick ? 0 : undefined}
              onKeyDown={(event) => {
                if (onRowClick && (event.key === "Enter" || event.key === " ")) {
                  onRowClick(row);
                }
              }}
            >
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={cn(
                    compact ? "px-5 py-3" : "px-5 py-3.5",
                    "text-[13.5px] text-[#344054]",
                    column.className,
                  )}
                >
                  {column.render(row)}
                </td>
              ))}
              {onRowClick ? (
                <td className="px-3 text-right">
                  <ChevronRight className="ml-auto size-4 text-[#D0D5DD] transition group-hover:translate-x-0.5 group-hover:text-[#475467]" />
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
