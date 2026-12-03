"use client";

import { useAuth } from "@/store/auth-store";

export function RoleSwitcher() {
  const { isAuthenticated } = useAuth();
  if (isAuthenticated) {
    return null;
  }
  return null;
}
