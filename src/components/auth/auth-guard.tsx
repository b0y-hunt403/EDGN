"use client";

/*
 * Frontend route guard.
 *
 * Keeps unauthenticated users out of the portals. It is a navigation convenience only: every API
 * call is independently authenticated and authorized by the backend.
 */

import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/store/auth-store";
import { LoadingState } from "@/components/shared/states";

const PUBLIC_ROUTES = ["/login", "/signup", "/forgot-password", "/verify", "/verify/help"];

export function AuthGuard({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  const isPublicRoute = PUBLIC_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(route + "/"),
  );

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated && !isPublicRoute) {
      router.replace("/login");
    }
  }, [isLoading, isAuthenticated, isPublicRoute, router]);

  // Only block non-public routes while the session bootstraps. Public routes
  // (login/signup) keep their children mounted during in-flight auth calls:
  // otherwise isLoading flipping around a login attempt would unmount the form,
  // wiping typed credentials and the error banner on remount.
  if (isLoading && !isPublicRoute) {
    return <LoadingState full />;
  }

  if (!isAuthenticated && !isPublicRoute) {
    return null;
  }

  return <>{children}</>;
}
