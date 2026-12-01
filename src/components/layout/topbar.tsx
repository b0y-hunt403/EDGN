"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ChevronDown,
  Fingerprint,
  LogOut,
  Menu,
  QrCode,
  Settings,
  ShieldCheck,
} from "lucide-react";
import { GlobalSearch } from "@/components/layout/global-search";
import { Brand } from "@/components/layout/brand";
import { NotificationPanel } from "@/components/layout/notification-panel";
import { useDemo } from "@/store/demo-store";
import { useAuth } from "@/store/auth-store";
import { translate } from "@/i18n/dictionaries";
import { cn } from "@/lib/utils";
import type { DemoRoleId } from "@/types";

const roleLabels: Record<DemoRoleId, string> = {
  "super-admin": "Platform Operator",
  regulator: "Regulator",
  "bank-admin": "Institution Admin",
  "bank-maker": "Issuer Maker",
  "bank-checker": "Issuer Checker",
  "bank-approver": "Issuer Approver",
  applicant: "Applicant",
  beneficiary: "Beneficiary",
};

export function Topbar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { currentUser, role, language, setLanguage } = useDemo();
  const { logout, user } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const activeRole = user?.roleId ?? role;
  const activePortal = user?.portal ?? currentUser.portal;
  const roleLabel = roleLabels[activeRole] ?? activeRole;
  const identity = user
    ? {
        initials: user.initials,
        name: user.name,
        email: user.email,
        title: user.title || currentUser.title,
        organization: user.organization,
      }
    : {
        initials: currentUser.initials,
        name: currentUser.name,
        email: currentUser.email,
        title: currentUser.title,
        organization: currentUser.organization,
      };

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      setMenuOpen(false);
      window.location.assign("/login");
    }
  }

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center border-b border-[#EAECF0] bg-white px-4 sm:px-6">
      <button
        type="button"
        onClick={onOpenMenu}
        className="mr-2 flex size-9 items-center justify-center rounded-lg text-[#475467] hover:bg-[#F2F4F7] lg:hidden"
        aria-label="Open navigation"
      >
        <Menu className="size-5" />
      </button>
      <Link
        href={`/${activePortal}`}
        className="mr-3 flex shrink-0 items-center lg:hidden"
        aria-label="NGELP Dashboard"
      >
        <Brand />
      </Link>
      <GlobalSearch />
      <div className="ml-auto flex items-center gap-2">
        <Link
          href="/verify"
          className="hidden h-9 items-center gap-1.5 rounded-full border border-[#EAECF0] bg-white px-3 text-[12.5px] font-medium text-[#344054] transition hover:border-[#D0D5DD] hover:bg-[#F9FAFB] lg:inline-flex"
        >
          <QrCode className="size-3.5 text-[#093566]" />
          <span>Public verification</span>
        </Link>
        <button
          type="button"
          onClick={() => setLanguage(language === "en" ? "am" : "en")}
          className="flex h-9 min-w-9 items-center justify-center rounded-full border border-[#EAECF0] bg-white px-2.5 text-[12px] font-medium text-[#475467] transition hover:border-[#D0D5DD] hover:bg-[#F9FAFB]"
          title={translate(language, "common.language")}
        >
          {language === "en" ? "EN" : "አማ"}
        </button>
        <NotificationPanel />

        <div className="relative ml-1">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            aria-label="Account menu"
            className={cn(
              "flex items-center gap-2.5 rounded-full border border-transparent py-1 pl-1 pr-2 transition hover:border-[#EAECF0] hover:bg-[#F9FAFB]",
              menuOpen && "border-[#EAECF0] bg-[#F9FAFB]",
            )}
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#093566] text-xs font-semibold text-white ring-2 ring-[#EEF4FA]">
              {identity.initials}
            </span>
            <span className="hidden max-w-36 text-left xl:block">
              <span className="block truncate text-[12.5px] font-semibold leading-tight text-[#101828]">
                {identity.name}
              </span>
              <span className="block truncate text-[11px] text-[#667085]">
                {roleLabel}
              </span>
            </span>
            <ChevronDown
              className={cn(
                "hidden size-3.5 text-[#667085] transition-transform sm:block",
                menuOpen && "rotate-180",
              )}
            />
          </button>

          {menuOpen ? (
            <>
              <button
                type="button"
                className="fixed inset-0 z-40 cursor-default"
                onClick={() => setMenuOpen(false)}
                aria-label="Close account menu"
              />
              <div
                role="menu"
                aria-label="User profile menu"
                className="absolute right-0 top-12 z-50 w-64 overflow-hidden rounded-xl border border-[#EAECF0] bg-white shadow-xl"
              >
                <div className="border-b border-[#F2F4F7] px-4 py-3.5">
                  <div className="flex items-center gap-3">
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#093566] text-xs font-semibold text-white">
                      {identity.initials}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold text-[#101828]">
                        {identity.name}
                      </p>
                      <p className="truncate text-[11.5px] text-[#667085]">
                        {identity.email || identity.organization}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between rounded-lg bg-[#EEF4FA] px-2.5 py-1.5">
                    <span className="text-[11px] font-medium text-[#475467]">
                      Role
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#093566]">
                      <ShieldCheck className="size-3.5" />
                      {roleLabel}
                    </span>
                  </div>
                </div>

                <div className="p-1.5">
                  <Link
                    href={`/${activePortal}/profile`}
                    role="menuitem"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-[#344054] transition hover:bg-[#F9FAFB] hover:text-[#101828]"
                  >
                    <Settings className="size-4 text-[#667085]" />
                    <span>Settings</span>
                  </Link>
                  <Link
                    href={`/${activePortal}/security`}
                    role="menuitem"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-[#344054] transition hover:bg-[#F9FAFB] hover:text-[#101828]"
                  >
                    <Fingerprint className="size-4 text-[#667085]" />
                    <span>Security</span>
                  </Link>
                </div>

                <div className="border-t border-[#F2F4F7] p-1.5">
                  <button
                    type="button"
                    role="menuitem"
                    disabled={loggingOut}
                    onClick={() => void handleLogout()}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-[#B42318] transition hover:bg-[#FEF3F2] disabled:opacity-50"
                  >
                    <LogOut className="size-4" />
                    <span>{loggingOut ? "Logging out…" : "Logout"}</span>
                  </button>
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </header>
  );
}
