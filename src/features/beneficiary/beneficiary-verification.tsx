"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { QrCode, Search, ShieldCheck } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form-controls";
import { PageHeader } from "@/components/shared/page-header";
import { useDemo } from "@/store/demo-store";

export function BeneficiaryVerification() {
  const { guarantees } = useDemo();
  const sampleRef = guarantees[0]?.verificationReference ?? "";
  const [reference, setReference] = useState(sampleRef);
  const router = useRouter();
  return (
    <>
      <PageHeader
        eyebrow="Authenticity verification"
        title="Verify a guarantee"
        description="Use an NGELP reference or QR verification token to inspect the live registry record."
      />
      <div className="mx-auto grid max-w-4xl gap-6 lg:grid-cols-2">
        <Card>
          <CardContent className="p-6">
            <div className="flex size-11 items-center justify-center rounded-lg bg-[#EEF4FA] text-[#093566]">
              <Search className="size-5" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-slate-950">
              Enter verification reference
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              Public verification excludes applicant banking details, collateral, evidence, and internal notes.
            </p>
            <Field label="Verification reference" className="mt-5">
              <Input
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                placeholder="NGELP-GUAR-2026-000001 or NGELP-V-..."
                className="font-mono"
              />
            </Field>
            <Button
              className="mt-4 w-full"
              disabled={!reference.trim()}
              onClick={() => router.push("/verify/" + encodeURIComponent(reference.trim()))}
            >
              <ShieldCheck className="size-4" />
              Verify authenticity
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex h-full flex-col items-center justify-center p-6 text-center">
            <div className="flex size-16 items-center justify-center rounded-xl bg-[#07182C] text-white">
              <QrCode className="size-7" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-slate-950">Registry QR Lookup</h2>
            <p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">
              {sampleRef
                ? `Verify ${sampleRef} directly against the NGELP registry.`
                : "Open the public verification lookup to scan or enter a guarantee reference."}
            </p>
            <Button
              variant="outline"
              className="mt-5"
              onClick={() =>
                router.push(sampleRef ? "/verify/" + encodeURIComponent(sampleRef) : "/verify")
              }
            >
              <QrCode className="size-4" />
              {sampleRef ? "Verify latest guarantee" : "Open public lookup"}
            </Button>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
