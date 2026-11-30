"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { RoleGuard } from "@/components/auth/role-guard";
import { ErrorState, LoadingState } from "@/components/shared/states";
import { useDemo } from "@/store/demo-store";
import { useAuth } from "@/store/auth-store";
import { DrawerProvider, useNewGuaranteeDrawer } from "@/store/drawer-store";
import { NewGuaranteeDrawer } from "@/features/applicant/new-guarantee-wizard";
import { cn } from "@/lib/utils";

function AppShellDrawers() {
  const { newGuaranteeOpen, closeNewGuarantee } = useNewGuaranteeDrawer();
  return <NewGuaranteeDrawer open={newGuaranteeOpen} onClose={closeNewGuarantee} />;
}

export function AppShell({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const { isLoading, error, role, setRole } = useDemo();
  const { isAuthenticated, user } = useAuth();

  // The authenticated role is authoritative. The demo store only supplies the presentation data
  // (mock workflow records) for that role; it can never upgrade the signed-in identity.
  useEffect(() => {
    if (user && role !== user.roleId) setRole(user.roleId);
  }, [user, role, setRole]);

  if (!isAuthenticated) {
    return null;
  }

  return (
    <RoleGuard>
      <DrawerProvider>
        <div className="min-h-screen bg-[#F7F8FA]">
          <Sidebar
            open={mobileOpen}
            onClose={() => setMobileOpen(false)}
            collapsed={collapsed}
            onToggleCollapsed={() => setCollapsed((value) => !value)}
          />
          <div
            className={cn(
              "min-h-screen transition-[margin] duration-200",
              collapsed ? "lg:ml-[72px]" : "lg:ml-[244px]",
            )}
          >
            <Topbar onOpenMenu={() => setMobileOpen(true)} />
            <main className="mx-auto w-full max-w-[1600px] px-4 py-5 sm:px-6 sm:py-6">
              {isLoading ? (
                <LoadingState full />
              ) : error ? (
                <ErrorState
                  description={error}
                  onRetry={() => window.location.reload()}
                />
              ) : (
                children
              )}
            </main>
          </div>
          <AppShellDrawers />
        </div>
      </DrawerProvider>
    </RoleGuard>
  );
}
