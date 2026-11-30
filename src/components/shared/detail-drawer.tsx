"use client";

import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const widths = {
  sm: "max-w-md",
  md: "max-w-lg",
  lg: "max-w-xl",
  xl: "max-w-2xl",
};

export function DetailDrawer({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [onClose, open]);

  if (!open) return null;
  return (
    <>
      <button
        type="button"
        className="fixed inset-0 z-[70] bg-slate-950/35 backdrop-blur-[1px]"
        onClick={onClose}
        aria-label="Close panel"
      />
      <aside
        className={cn(
          "fixed inset-y-0 right-0 z-[80] flex w-full flex-col border-l border-[#EAECF0] bg-white shadow-2xl",
          widths[size],
        )}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#EAECF0] px-6 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-[16px] font-semibold text-[#101828]">{title}</h2>
            {description ? (
              <p className="mt-0.5 text-xs leading-5 text-[#667085]">{description}</p>
            ) : null}
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="-mr-1.5 size-8 shrink-0 p-0"
            onClick={onClose}
            aria-label="Close panel"
          >
            <X className="size-4" />
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer ? (
          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#EAECF0] bg-[#F9FAFB] px-6 py-4">
            {footer}
          </div>
        ) : null}
      </aside>
    </>
  );
}
