"use client";

import Link from "next/link";
import { ArrowRight, CheckCircle2, ExternalLink, LockKeyhole, RotateCcw, Server } from "lucide-react";
import { Button, buttonStyles } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { useDemo } from "@/store/demo-store";

const journey = [
  { role: "Applicant", href: "/applicant/applications/new", title: "Submit a guarantee application to the NGELP API", reference: "POST /api/v1/applications" },
  { role: "Issuer Maker", href: "/bank/drafts", title: "Prepare the issuer-side review package", reference: "Development Bank of Example" },
  { role: "Issuer Checker", href: "/bank/pending-reviews", title: "Independently validate the application", reference: "Maker–checker separation" },
  { role: "Issuer Approver", href: "/bank/pending-approvals", title: "Authorize and sign the guarantee", reference: "Signature ledger" },
  { role: "Beneficiary", href: "/beneficiary", title: "Receive, verify and claim against the instrument", reference: "Example Regional Procurement Authority" },
  { role: "Public", href: "/verify", title: "Verify the guarantee without disclosing sensitive data", reference: "EDGN-V-2026-004871" },
  { role: "Regulator", href: "/admin", title: "Review cross-institution oversight data and audit events", reference: "Example Regulatory Authority" },
];

export function DemoHelp() {
  const { resetDemo, busyAction, addToast } = useDemo();
  return (
    <>
      <PageHeader eyebrow="Presenter workspace" title="NGELP demonstration guide" description="A concise, connected route through the platform's applicant, issuer, beneficiary, public, and oversight experiences." actions={<Button variant="outline" loading={busyAction === "reset-demo"} onClick={() => void resetDemo()}><RotateCcw className="size-4" />Reset demo state</Button>} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="overflow-hidden"><CardHeader title="Recommended end-to-end presentation" description="Allow about 10–12 minutes for the core connected workflow." /><div className="divide-y divide-slate-100">{journey.map((item, index) => <Link key={item.role} href={item.href} className="group flex gap-4 px-5 py-4 transition hover:bg-slate-50"><div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#07182C] text-xs font-bold text-white">{index + 1}</div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="text-xs font-bold uppercase tracking-wider text-[#103B63]">{item.role}</p><span className="font-mono text-[10px] text-slate-400">{item.reference}</span></div><p className="mt-1 text-sm font-semibold text-slate-900">{item.title}</p></div><ArrowRight className="mt-2 size-4 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-slate-600" /></Link>)}</div></Card>
        <div className="space-y-5">
          <Card><CardHeader title="Demo controls" /><CardContent className="space-y-4">
            <div className="flex gap-3"><LockKeyhole className="mt-0.5 size-4 shrink-0 text-[#103B63]" /><div><p className="text-xs font-semibold text-slate-800">API-verified sign-in</p><p className="mt-1 text-[11px] leading-5 text-slate-500">Use the email and password from the login page. The API checks BCrypt hashes and account status; arbitrary credentials are rejected.</p></div></div>
            <div className="flex gap-3"><Server className="mt-0.5 size-4 shrink-0 text-[#103B63]" /><div><p className="text-xs font-semibold text-slate-800">Persisted applications</p><p className="mt-1 text-[11px] leading-5 text-slate-500">Wizard submissions are written to Neon Postgres and appear in the institution-scoped API lists.</p></div></div>
            <div className="flex gap-3"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#103B63]" /><div><p className="text-xs font-semibold text-slate-800">Role-correct portals</p><p className="mt-1 text-[11px] leading-5 text-slate-500">The signed-in role determines navigation. Portal switching is not available because identity is authoritative.</p></div></div>
          </CardContent></Card>
          <Card className="border-emerald-200 bg-emerald-50/60"><CardContent className="flex gap-3 p-4"><CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-700" /><div><p className="text-xs font-semibold text-emerald-900">Best public reference</p><p className="mt-1 font-mono text-[11px] text-emerald-700">EDGN-V-2026-004871</p><Link href="/verify/EDGN-V-2026-004871" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-800">Open verification <ExternalLink className="size-3" /></Link></div></CardContent></Card>
          <button type="button" onClick={() => addToast("Presenter note saved", "Notes stay local in this frontend demonstration.", "info")} className={buttonStyles("outline") + " w-full"}>Save presenter checkpoint</button>
        </div>
      </div>
    </>
  );
}
