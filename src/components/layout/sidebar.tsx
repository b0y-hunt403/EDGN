"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronDown, PanelLeft, X } from "lucide-react";
import { Brand } from "@/components/layout/brand";
import { navigation } from "@/config/navigation";
import { cn } from "@/lib/utils";
import { hasPermission } from "@/config/permissions";
import { useDemo } from "@/store/demo-store";
import { useNewGuaranteeDrawer } from "@/store/drawer-store";

const DRAWER_ROUTES = new Set(["/applicant/applications/new", "/bank/create"]);

export function Sidebar({
  open,
  onClose,
  collapsed,
  onToggleCollapsed,
}: {
  open: boolean;
  onClose: () => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
}) {
  const pathname = usePathname();
  const { role } = useDemo();
  const { openNewGuarantee } = useNewGuaranteeDrawer();
  const sections = navigation[role];
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const next: Record<string, boolean> = {};
    for (const section of sections) {
      for (const item of section.items) {
        if (item.children && item.children.length > 0) {
          const hasActiveChild =
            pathname === item.href ||
            item.children.some(
              (child) => pathname === child.href || pathname.startsWith(child.href + "/"),
            );
          if (hasActiveChild) {
            next[item.href] = true;
          }
        }
      }
    }
    if (Object.keys(next).length > 0) {
      setExpandedGroups((prev) => ({ ...prev, ...next }));
    }
  }, [pathname, sections]);

  const toggleGroup = (key: string) => {
    setExpandedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <>
      {open ? (
        <button
          className="fixed inset-0 z-40 bg-slate-950/30 backdrop-blur-[1px] lg:hidden"
          onClick={onClose}
          aria-label="Close navigation"
        />
      ) : null}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex flex-col border-r border-[#EAECF0] bg-white text-[#475467] transition-[width,transform] duration-200 lg:translate-x-0",
          open ? "translate-x-0 shadow-xl" : "-translate-x-full lg:shadow-none",
          collapsed ? "lg:w-[72px]" : "w-[260px] lg:w-[244px]",
        )}
      >
        <div
          className={cn(
            "flex h-16 shrink-0 items-center border-b border-[#F2F4F7] px-4",
            collapsed ? "lg:justify-center lg:px-2" : "justify-between",
          )}
        >
          <Brand compact={collapsed} />
          <button
            type="button"
            onClick={onToggleCollapsed}
            className="hidden size-8 items-center justify-center rounded-lg text-[#667085] transition hover:bg-[#F2F4F7] hover:text-[#101828] lg:flex"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            <PanelLeft className="size-[17px]" />
          </button>
          <button
            type="button"
            className="flex size-8 items-center justify-center rounded-lg text-[#667085] hover:bg-[#F2F4F7] hover:text-[#101828] lg:hidden"
            onClick={onClose}
            aria-label="Close sidebar"
          >
            <X className="size-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3">
          {sections.map((section, sectionIndex) => (
            <div
              key={section.label ?? String(sectionIndex)}
              className={cn(
                sectionIndex > 0 && "mt-3 border-t border-[#F2F4F7] pt-3",
              )}
            >
              {section.label ? (
                <p
                  className={cn(
                    "mb-1.5 px-2.5 text-[10.5px] font-medium tracking-[0.04em] text-[#98A2B3]",
                    collapsed && "lg:hidden",
                  )}
                >
                  {section.label}
                </p>
              ) : null}
              <div className="space-y-0.5">
                {section.items.map((item) => {
                  const isAllowed =
                    !item.permission || !item.module || hasPermission(role, item.module, item.permission);
                  if (!isAllowed) return null;
                  const hasChildren = Boolean(item.children && item.children.length > 0);
                  const active = hasChildren
                    ? pathname === item.href ||
                      item.children!.some(
                        (child) => pathname === child.href || pathname.startsWith(child.href + "/"),
                      )
                    : pathname === item.href ||
                      (item.href !== "/" && pathname.startsWith(item.href + "/"));
                  const isExpanded = Boolean(expandedGroups[item.href]);
                  const Icon = item.icon;
                  const isNumericBadge = item.badge && /^\d+$/.test(item.badge);
                  const isDrawerItem = DRAWER_ROUTES.has(item.href);

                  if (hasChildren) {
                    return (
                      <div key={item.href} className="space-y-0.5">
                        <button
                          type="button"
                          title={collapsed ? item.label : undefined}
                          onClick={() => toggleGroup(item.href)}
                          aria-expanded={isExpanded}
                          className={cn(
                            "group relative flex h-9.5 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13.5px] transition",
                            active
                              ? "bg-[#EEF4FA] font-semibold text-[#093566]"
                              : "font-medium text-[#475467] hover:bg-[#F9FAFB] hover:text-[#101828]",
                            collapsed && "lg:justify-center lg:px-2",
                          )}
                        >
                          {active && !collapsed ? (
                            <span
                              aria-hidden="true"
                              className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[#093566]"
                            />
                          ) : null}
                          <Icon
                            className={cn(
                              "size-[17px] shrink-0 transition",
                              active
                                ? "text-[#093566]"
                                : "text-[#667085] group-hover:text-[#344054]",
                            )}
                          />
                          <span
                            className={cn(
                              "min-w-0 flex-1 truncate",
                              collapsed && "lg:hidden",
                            )}
                          >
                            {item.label}
                          </span>
                          <ChevronDown
                            className={cn(
                              "size-4 shrink-0 text-[#667085] transition-transform duration-150",
                              isExpanded && "rotate-180",
                              collapsed && "lg:hidden",
                            )}
                          />
                        </button>
                        {isExpanded && !collapsed ? (
                          <div className="ml-4 space-y-0.5 border-l border-[#EAECF0] pl-2.5">
                            {item.children!.map((child) => {
                              const childActive =
                                child.href === item.href
                                  ? pathname === child.href
                                  : pathname === child.href ||
                                    pathname.startsWith(child.href + "/");
                              return (
                                <Link
                                  key={child.href}
                                  href={child.href}
                                  onClick={() => onClose()}
                                  className={cn(
                                    "flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] transition",
                                    childActive
                                      ? "bg-[#EEF4FA] font-semibold text-[#093566]"
                                      : "font-medium text-[#475467] hover:bg-[#F9FAFB] hover:text-[#101828]",
                                  )}
                                >
                                  <span
                                    className={cn(
                                      "size-1.5 shrink-0 rounded-full",
                                      childActive ? "bg-[#093566]" : "bg-[#CBD5E1]",
                                    )}
                                  />
                                  <span className="min-w-0 flex-1 truncate">{child.label}</span>
                                </Link>
                              );
                            })}
                          </div>
                        ) : null}
                      </div>
                    );
                  }

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      title={collapsed ? item.label : undefined}
                      onClick={(event) => {
                        if (isDrawerItem) {
                          event.preventDefault();
                          openNewGuarantee();
                        }
                        onClose();
                      }}
                      className={cn(
                        "group relative flex h-9.5 items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] transition",
                        active
                          ? "bg-[#EEF4FA] font-semibold text-[#093566]"
                          : "font-medium text-[#475467] hover:bg-[#F9FAFB] hover:text-[#101828]",
                        collapsed && "lg:justify-center lg:px-2",
                      )}
                    >
                      {active && !collapsed ? (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[#093566]"
                        />
                      ) : null}
                      <Icon
                        className={cn(
                          "size-[17px] shrink-0 transition",
                          active
                            ? "text-[#093566]"
                            : "text-[#667085] group-hover:text-[#344054]",
                        )}
                      />
                      <span
                        className={cn(
                          "min-w-0 flex-1 truncate",
                          collapsed && "lg:hidden",
                        )}
                      >
                        {item.label}
                      </span>
                      {item.badge ? (
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[10.5px] font-semibold",
                            isNumericBadge
                              ? "bg-[#ECFDF3] text-[#027A48]"
                              : "bg-[#F2F4F7] text-[#667085]",
                            collapsed && "lg:hidden",
                          )}
                        >
                          {item.badge}
                        </span>
                      ) : null}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </aside>
    </>
  );
}
