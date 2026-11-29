"use client";

/*
 * Frontend portal-role guard.
 *
 * Prevents an authenticated identity from opening the wrong portal. The authoritative RBAC check
 * is enforced by the NestJS API on every request, not by this component.
 */

import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/store/auth-store";
import { LoadingState } from "@/components/shared/states";

const PORTAL_ROLES: Record<string, string[]> = {
  applicant: ["applicant"],
  beneficiary: ["beneficiary"],
  bank: ["bank-admin", "bank-maker", "bank-checker", "bank-approver"],
  admin: ["super-admin", "regulator"],
};

export function RoleGuard({ children }: { children: ReactNode }) {
  const { user, isAuthenticated } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  const portal = pathname.split("/")[1];
  const allowedRoles = PORTAL_ROLES[portal];

  const hasAccess = !allowedRoles || !user || allowedRoles.includes(user.roleId);

  useEffect(() => {
    if (isAuthenticated && !hasAccess) {
      router.replace("/unauthorized");
    }
  }, [isAuthenticated, hasAccess, router]);

  if (!hasAccess) {
    return null;
  }

  return <>{children}</>;
}
