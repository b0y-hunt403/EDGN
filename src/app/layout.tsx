import type { Metadata } from "next";
import { Poppins } from "next/font/google";
import "@/app/globals.css";
import { AuthProvider } from "@/store/auth-store";
import { DemoProvider } from "@/store/demo-store";
import { NgelpApiProvider } from "@/lib/ngelp-api-context";
import { AuthGuard } from "@/components/auth/auth-guard";
import { ToastStack } from "@/components/shared/toast-stack";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-poppins",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "NGELP · National Guarantee Exchange and Lifecycle Platform",
    template: "%s · NGELP",
  },
  description:
    "National Guarantee Exchange and Lifecycle Platform: multi-institution guarantee applications, " +
    "registry, verification and lifecycle.",
  icons: {
    icon: "/ngelp-logo.png",
    shortcut: "/ngelp-logo.png",
    apple: "/ngelp-logo.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={poppins.variable}>
      <body className="font-sans antialiased">
        <AuthProvider>
          <NgelpApiProvider>
            <DemoProvider>
              <AuthGuard>{children}</AuthGuard>
              <ToastStack />
            </DemoProvider>
          </NgelpApiProvider>
        </AuthProvider>
      </body>
    </html>
  );
}