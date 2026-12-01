"use client";

import { useAuth } from "@/store/auth-store";

export function RoleSwitcher() {
  const { isAuthenticated } = useAuth();
  // In authenticated NGELP sessions, role switching is disabled; role context comes strictly from the backend session.
  if (isAuthenticated) {
    return null;
  }
  return null;
}
