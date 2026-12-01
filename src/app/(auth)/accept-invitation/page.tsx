import type { Metadata } from "next";
import { AcceptInvitationPage } from "@/features/auth/accept-invitation-page";

export const metadata: Metadata = {
  title: "Accept invitation",
};

export default function AcceptInvitationRoute() {
  return <AcceptInvitationPage />;
}
