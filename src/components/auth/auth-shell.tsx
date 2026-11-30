"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Globe, QrCode } from "lucide-react";
import { Brand } from "@/components/layout/brand";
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
      <header className="w-full border-b border-[#E2E8F0] bg-white font-sans">
        <div className="flex h-16 w-full items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link
            href="/login"
            className="group inline-flex items-center focus:outline-none"
            aria-label="NGELP Home"
          >
            <Brand />
          </Link>

          <nav
            aria-label="Header navigation"
            className="flex items-center gap-2 sm:gap-2.5"
          >
            <Link
              href="/verify"
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#CBD5E1]/90 bg-[#F8FAFC] px-3.5 text-[13px] font-medium tracking-[-0.01em] text-[#0F172A] transition hover:border-[#093566]/40 hover:bg-[#EEF4FA] hover:text-[#093566]"
            >
              <QrCode className="size-4 text-[#093566]" />
              <span className="hidden sm:inline">Public verification</span>
              <span className="sm:hidden">Verify</span>
            </Link>
            <span className="hidden h-4 w-px bg-[#E2E8F0] sm:block" aria-hidden="true" />
            <button
              type="button"
              onClick={() => setLanguage(language === "en" ? "am" : "en")}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 text-[13px] font-medium tracking-[-0.01em] text-[#334155] transition hover:border-[#CBD5E1] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
              aria-label="Toggle language"
            >
              <Globe className="size-3.5 text-[#64748B]" />
              <span>{language === "en" ? "EN" : "አማ"}</span>
            </button>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex flex-1 items-center justify-center px-4 py-8 sm:px-6 sm:py-12">
        <div className={cn("w-full", maxWidth)}>{children}</div>
      </main>

      {/* Institutional Footer */}
      {/* <footer className="px-4 py-5 text-center text-xs text-[#64748B]">
        © 2026 NGELP · National Guarantee Exchange and Lifecycle Platform. All rights reserved.
      </footer> */}
    </div>
  );
}
