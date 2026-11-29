import type { Metadata } from "next";
import { ForgotPasswordPage } from "@/features/auth/forgot-password-page";

export const metadata: Metadata = {
  title: "Reset password",
};

export default function ForgotPasswordRoute() {
  return <ForgotPasswordPage />;
}
