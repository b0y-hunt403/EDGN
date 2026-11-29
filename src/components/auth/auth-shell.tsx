"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Globe, HelpCircle, QrCode, ShieldCheck } from "lucide-react";
import { useDemo } from "@/store/demo-store";
import { cn } from "@/lib/utils";

export function AuthShell({
  children,
  maxWidth = "max-w-[920px]",
}: {
  children: ReactNode;
  maxWidth?: string;
}) {
  const { language, setLanguage } = useDemo();

  return (
    <div className="relative flex min-h-screen flex-col justify-between bg-[#E9EEF4] text-[#1E293B]">
      {/* Clean Enterprise Top Bar */}
      <header className="w-full border-b border-[#E2E8F0] bg-white">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 sm:px-8">
          <Link
            href="/login"
            className="group inline-flex items-center gap-2.5 focus:outline-none"
          >
            <span className="flex size-9 items-center justify-center rounded-lg bg-[#0B4A7D] text-white shadow-2xs transition group-hover:bg-[#083861]">
              <ShieldCheck className="size-5" />
            </span>
            <div className="leading-tight">
              <span className="block text-[16px] font-bold tracking-[0.14em] text-[#0F172A]">
                NGELP
              </span>
              <span className="hidden text-[10px] font-medium tracking-wider text-[#64748B] uppercase sm:block">
                Guarantee Exchange Platform
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/verify"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-[#334155] transition hover:border-[#CBD5E1] hover:bg-[#F8FAFC]"
            >
              <QrCode className="size-3.5 text-[#0B4A7D]" />
              <span className="hidden sm:inline">Public verification</span>
              <span className="sm:hidden">Verify</span>
            </Link>
            <Link
              href="/verify/help"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-[#0B4A7D] transition hover:bg-[#F1F5F9]"
            >
              <HelpCircle className="size-4" />
              <span>Help</span>
            </Link>
            <button
              type="button"
              onClick={() => setLanguage(language === "en" ? "am" : "en")}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-[#334155] transition hover:border-[#CBD5E1] hover:bg-[#F8FAFC]"
              aria-label="Toggle language"
            >
              <Globe className="size-3.5 text-[#64748B]" />
              <span>{language === "en" ? "EN" : "አማ"}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex flex-1 items-center justify-center px-4 py-8 sm:px-6 sm:py-12">
        <div className={cn("w-full", maxWidth)}>{children}</div>
      </main>

      {/* Institutional Footer */}
      <footer className="px-4 py-5 text-center text-xs text-[#64748B]">
        © 2026 NGELP · National Guarantee Exchange and Lifecycle Platform. All rights reserved.
      </footer>
    </div>
  );
}
