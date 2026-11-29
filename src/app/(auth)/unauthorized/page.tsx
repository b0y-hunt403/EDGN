import type { Metadata } from "next";
import { UnauthorizedPage } from "@/features/auth/unauthorized-page";

export const metadata: Metadata = {
  title: "Access denied",
};

export default function UnauthorizedRoute() {
  return <UnauthorizedPage />;
}
