"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  FileSearch,
  LockKeyhole,
  QrCode,
  Search,
  ShieldCheck,
} from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form-controls";

export function VerifyLanding() {
  const [reference, setReference] = useState("");
  const [validationError, setValidationError] = useState("");
  const router = useRouter();

  const verify = () => {
    const value = reference.trim();
    if (!value) {
      setValidationError("Enter a guarantee verification reference to check the registry.");
      return;
    }
    setValidationError("");
    router.push("/verify/" + encodeURIComponent(value));
  };

  return (
    <AuthShell maxWidth="max-w-[1160px]">
      <div className="space-y-7">
        <div className="text-center">
          <h1 className="text-[30px] font-bold tracking-[0.14em] text-[#0F172A] uppercase sm:text-[32px]">
            PUBLIC VERIFICATION
          </h1>
          <div className="mx-auto mt-2.5 h-[3px] w-12 rounded-full bg-[#093566]" />
        </div>

        <div className="bg-white p-8 shadow-[0_20px_50px_-24px_rgba(15,23,42,0.18)] sm:px-12 sm:py-12 lg:px-14">
          <div className="mx-auto max-w-3xl text-center">
            <div className="inline-flex items-center gap-2 bg-[#EEF4FA] px-3 py-1.5 text-[11px] font-semibold text-[#093566]">
              <ShieldCheck className="size-3.5" />
              Central Digital Guarantee Registry
            </div>
            <h2 className="mt-4 text-2xl font-semibold tracking-tight text-[#0F172A] sm:text-3xl">
              Verify a bank guarantee with confidence
            </h2>
            <p className="mx-auto mt-3 max-w-2xl text-sm leading-6 text-[#64748B]">
              Confirm authenticity, issuing institution, validity dates, and current registry
              status using the verification reference printed on the signed certificate.
            </p>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                verify();
              }}
              className="mt-7"
            >
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <div className="relative min-w-0 flex-1">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#94A3B8]" />
                  <Input
                    value={reference}
                    onChange={(event) => {
                      setReference(event.target.value);
                      if (validationError) setValidationError("");
                    }}
                    className="h-11 rounded-lg border-[#CBD5E1] pl-10 font-mono text-sm"
                    placeholder="Enter verification reference (e.g. EDGN-V-2026-...)"
                    aria-label="Verification reference"
                  />
                </div>
                <Button type="submit" size="lg" className="h-11 rounded-lg px-6">
                  Verify authenticity
                  <ArrowRight className="size-4" />
                </Button>
              </div>
              {validationError ? (
                <p className="mt-2 text-left text-xs font-medium text-[#DC2626]">
                  {validationError}
                </p>
              ) : null}
            </form>
          </div>

          <div className="mt-10 grid gap-4 border-t border-[#F1F5F9] pt-8 md:grid-cols-3">
            {[
              {
                icon: FileSearch,
                title: "Registry match",
                description:
                  "Confirms the reference exists in the authoritative NGELP guarantee registry.",
              },
              {
                icon: LockKeyhole,
                title: "Document integrity",
                description:
                  "Validates that the signed instrument version matches its cryptographic hash.",
              },
              {
                icon: CheckCircle2,
                title: "Current status",
                description:
                  "Displays active, claimed, expired, released, or discharged registry state.",
              },
            ].map((item) => (
              <div key={item.title} className="bg-[#F8FAFC] p-5">
                <div className="flex size-10 items-center justify-center rounded-lg bg-[#EEF4FA] text-[#093566]">
                  <item.icon className="size-5" />
                </div>
                <h3 className="mt-3.5 text-sm font-semibold text-[#0F172A]">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-xs leading-5 text-[#64748B]">
                  {item.description}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-7 flex items-center justify-center gap-2 text-center text-xs text-[#64748B]">
            <QrCode className="size-4 shrink-0 text-[#093566]" />
            <span>
              Public verification excludes confidential collateral, banking instructions, private
              evidence, and internal audit logs.
            </span>
          </div>
        </div>
      </div>
    </AuthShell>
  );
}
