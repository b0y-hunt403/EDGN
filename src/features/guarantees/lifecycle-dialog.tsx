"use client";

import { useState } from "react";
import { CalendarDays, FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form-controls";
import { DetailDrawer } from "@/components/shared/detail-drawer";
import { useDemo } from "@/store/demo-store";
import type { Guarantee } from "@/types";

export function LifecycleDialog({
  guarantee,
  kind,
  open,
  onClose,
}: {
  guarantee: Guarantee;
  kind: "Extension" | "Amendment" | "Additional guarantee" | "Release";
  open: boolean;
  onClose: () => void;
}) {
  const [reason, setReason] = useState(
    kind === "Extension"
      ? "Contract implementation schedule has been extended by the beneficiary."
      : "",
  );
  const [date, setDate] = useState("2027-12-31");
  const [proposedAmount, setProposedAmount] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const { createLifecycleRequest, uploadDocument } = useDemo();

  const submit = async () => {
    if (!reason.trim()) return;
    setLoading(true);
    try {
      const numericAmount = Number(proposedAmount.replaceAll(",", ""));
      const result = await createLifecycleRequest({
        guaranteeIdOrRef: guarantee.id,
        requestType: kind,
        requestedValue:
          kind === "Extension"
            ? date
            : kind === "Amendment" && numericAmount > 0
              ? String(numericAmount)
              : undefined,
        proposedExpiryDate:
          kind === "Extension" || kind === "Amendment" ? date : undefined,
        proposedAmount:
          kind === "Amendment" && numericAmount > 0 ? numericAmount : undefined,
        reason: reason.trim(),
      });
      if (result && file) {
        await uploadDocument(file, "GUARANTEE", guarantee.id, `Lifecycle ${kind}`);
      }
      if (result) {
        onClose();
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <DetailDrawer
      open={open}
      onClose={onClose}
      title={"Request " + kind.toLowerCase()}
      description={guarantee.reference}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!reason.trim()} loading={loading} onClick={() => void submit()}>
            Submit request
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {kind === "Extension" || kind === "Amendment" ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Current expiry">
              <Input value={guarantee.expiryDate} disabled />
            </Field>
            <Field label="Requested new expiry" required={kind === "Extension"}>
              <div className="relative">
                <CalendarDays className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <Input
                  type="date"
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                  className="pl-9"
                />
              </div>
            </Field>
          </div>
        ) : null}
        {kind === "Amendment" ? (
          <Field label="Proposed new amount (ETB, optional)">
            <Input
              type="number"
              min={1}
              value={proposedAmount}
              onChange={(event) => setProposedAmount(event.target.value)}
              placeholder={`Current: ${guarantee.amount}`}
            />
          </Field>
        ) : null}
        <Field label="Reason" required>
          <Textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={"Explain the reason for this " + kind.toLowerCase()}
          />
        </Field>
        <label className="flex w-full cursor-pointer items-center gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-left hover:border-[#093566]/50 hover:bg-[#EEF4FA]">
          <input
            type="file"
            className="hidden"
            accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <div className="flex size-9 items-center justify-center rounded-lg bg-white text-[#093566] shadow-sm">
            <FileUp className="size-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-800">
              {file ? file.name : "Add supporting document"}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {file ? `${Math.round(file.size / 1024)} KB selected` : "PDF, DOCX, JPG or PNG"}
            </p>
          </div>
        </label>
      </div>
    </DetailDrawer>
  );
}
