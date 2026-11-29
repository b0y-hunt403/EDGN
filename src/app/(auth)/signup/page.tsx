import type { Metadata } from "next";
import { SignupPage } from "@/features/auth/signup-page";

export const metadata: Metadata = {
  title: "Create account",
};

export default function SignupRoute() {
  return <SignupPage />;
}
