"use client";

import { useState } from "react";
import Link from "next/link";
import {
  CalendarPlus,
  Check,
  CheckCircle2,
  FilePenLine,
  FilePlus2,
  Plus,
  X,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button, buttonStyles } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { DetailDrawer } from "@/components/shared/detail-drawer";
import { EmptyState } from "@/components/shared/states";
import { Field, Input, Select, Textarea } from "@/components/ui/form-controls";
import { useDemo } from "@/store/demo-store";

const icons = {
  Extension: CalendarPlus,
  Amendment: FilePenLine,
  "Additional guarantee": FilePlus2,
  Release: CheckCircle2,
};

export function LifecycleRequests({
  mode = "all",
}: {
  mode?: "all" | "extensions" | "releases";
}) {
  const {
    guarantees,
    lifecycleRequests,
    currentUser,
    createLifecycleRequest,
    decideLifecycleRequest,
    busyAction,
  } = useDemo();
  const [open, setOpen] = useState(false);
  const [requestType, setRequestType] = useState<
    "Extension" | "Amendment" | "Additional guarantee" | "Release"
  >(mode === "extensions" ? "Extension" : mode === "releases" ? "Release" : "Extension");
  const [selectedGuarantee, setSelectedGuarantee] = useState(guarantees[0]?.id ?? "");
  const [requestedDate, setRequestedDate] = useState("2027-12-31");
  const [proposedAmount, setProposedAmount] = useState("");
  const [reason, setReason] = useState("Contract schedule or authorized lifecycle requirement.");
  const [decisionTarget, setDecisionTarget] = useState<{
    id: string;
    reference: string;
    decision: "APPROVED" | "REJECTED";
  } | null>(null);
  const [decisionReason, setDecisionReason] = useState("");
  const [issuerConfRef, setIssuerConfRef] = useState("");

  const records = lifecycleRequests.filter(
    (item) =>
      mode === "all" ||
      (mode === "extensions" && item.requestType === "Extension") ||
      (mode === "releases" && item.requestType === "Release"),
  );

  const portalPrefix =
    currentUser.portal === "beneficiary"
      ? "/beneficiary"
      : currentUser.portal === "bank"
        ? "/bank"
        : "/applicant";

  const canDecide =
    currentUser.roleId === "bank-checker" ||
    currentUser.roleId === "bank-approver";

  const submit = async () => {
    const target = selectedGuarantee || guarantees[0]?.id;
    if (!target || !reason.trim()) return;
    const numericAmount = Number(proposedAmount.replaceAll(",", ""));
    const created = await createLifecycleRequest({
      guaranteeIdOrRef: target,
      requestType,
      requestedValue:
        requestType === "Extension"
          ? requestedDate
          : requestType === "Amendment" && numericAmount > 0
            ? String(numericAmount)
            : undefined,
      proposedExpiryDate:
        requestType === "Extension" || requestType === "Amendment" ? requestedDate : undefined,
      proposedAmount:
        requestType === "Amendment" && numericAmount > 0 ? numericAmount : undefined,
      reason: reason.trim(),
    });
    if (created) {
      setOpen(false);
    }
  };

  const submitDecision = async () => {
    if (!decisionTarget || decisionReason.trim().length < 3) return;
    await decideLifecycleRequest(
      decisionTarget.id,
      decisionTarget.decision,
      decisionReason.trim(),
      issuerConfRef.trim() || undefined,
    );
    setDecisionTarget(null);
    setDecisionReason("");
    setIssuerConfRef("");
  };

  return (
    <>
      <PageHeader
        title={
          mode === "extensions"
            ? "Extension requests"
            : mode === "releases"
              ? "Release requests"
              : "Lifecycle requests"
        }
        actions={
          guarantees.length > 0 && currentUser.portal !== "admin" ? (
            <Button onClick={() => setOpen(true)}>
              <Plus className="size-4" />
              New request
            </Button>
          ) : undefined
        }
      />
      <div className="grid gap-4">
        {records.length === 0 ? (
          <Card>
            <EmptyState
              title="No lifecycle requests"
              description="Submitted extension, amendment, additional guarantee, and release requests appear here."
            />
          </Card>
        ) : (
          records.map((item) => {
            const Icon = icons[item.requestType as keyof typeof icons] ?? FilePenLine;
            return (
              <Card key={item.id}>
                <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                  <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-[#EEF4FA] text-[#093566]">
                    <Icon className="size-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-mono text-xs font-bold text-[#07182C]">
                        {item.reference}
                      </p>
                      <StatusBadge status={item.status} />
                    </div>
                    <p className="mt-1 text-sm font-semibold text-slate-800">
                      {item.requestType} · {item.guaranteeReference}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {item.requestedValue || item.reason} · Updated{" "}
                      {new Date(item.updatedAt).toLocaleDateString("en-GB")}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {canDecide && item.status === "PENDING_APPROVAL" ? (
                      <>
                        <Button
                          size="sm"
                          loading={busyAction === "decide-lifecycle-" + item.id}
                          onClick={() => {
                            setDecisionTarget({
                              id: item.id,
                              reference: item.reference,
                              decision: "APPROVED",
                            });
                            setDecisionReason("Approved by authorized issuer reviewer.");
                            setIssuerConfRef("");
                          }}
                        >
                          <Check className="size-3.5" />
                          Approve
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setDecisionTarget({
                              id: item.id,
                              reference: item.reference,
                              decision: "REJECTED",
                            });
                            setDecisionReason("Declined by authorized issuer reviewer.");
                            setIssuerConfRef("");
                          }}
                        >
                          <X className="size-3.5" />
                          Reject
                        </Button>
                      </>
                    ) : null}
                    <Link
                      href={`${portalPrefix}/guarantees/${encodeURIComponent(item.guaranteeId)}`}
                      className={buttonStyles("outline", "sm")}
                    >
                      View guarantee
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </div>
      <DetailDrawer
        open={open}
        onClose={() => setOpen(false)}
        title="Create lifecycle request"
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!reason.trim() || guarantees.length === 0}
              loading={busyAction !== null}
              onClick={() => void submit()}
            >
              Submit request
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Guarantee" required>
            <Select
              value={selectedGuarantee || guarantees[0]?.id || ""}
              onChange={(e) => setSelectedGuarantee(e.target.value)}
            >
              {guarantees.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.reference} · {g.type}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Request type" required>
            <Select
              value={requestType}
              onChange={(e) =>
                setRequestType(
                  e.target.value as "Extension" | "Amendment" | "Additional guarantee" | "Release",
                )
              }
            >
              <option value="Extension">Extension</option>
              <option value="Amendment">Amendment</option>
              <option value="Additional guarantee">Additional guarantee</option>
              <option value="Release">Release</option>
            </Select>
          </Field>
          {requestType === "Extension" || requestType === "Amendment" ? (
            <Field label="Proposed new expiry date" required={requestType === "Extension"}>
              <Input
                type="date"
                value={requestedDate}
                onChange={(e) => setRequestedDate(e.target.value)}
              />
            </Field>
          ) : null}
          {requestType === "Amendment" ? (
            <Field label="Proposed new amount (ETB, optional)">
              <Input
                type="number"
                min={1}
                value={proposedAmount}
                onChange={(e) => setProposedAmount(e.target.value)}
                placeholder="Leave blank to keep existing amount"
              />
            </Field>
          ) : null}
          <Field label="Justification" required>
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain the contractual or operational basis for this request"
            />
          </Field>
        </div>
      </DetailDrawer>
      <DetailDrawer
        open={decisionTarget !== null}
        onClose={() => setDecisionTarget(null)}
        title={
          decisionTarget
            ? `${decisionTarget.decision === "APPROVED" ? "Approve" : "Reject"} ${decisionTarget.reference}`
            : ""
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setDecisionTarget(null)}>
              Cancel
            </Button>
            <Button
              variant={decisionTarget?.decision === "REJECTED" ? "danger" : "primary"}
              disabled={decisionReason.trim().length < 3}
              loading={decisionTarget !== null && busyAction === "decide-lifecycle-" + decisionTarget.id}
              onClick={() => void submitDecision()}
            >
              Confirm {decisionTarget?.decision === "APPROVED" ? "approval" : "rejection"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Decision justification" required>
            <Textarea
              value={decisionReason}
              onChange={(e) => setDecisionReason(e.target.value)}
              placeholder="Provide reason for lifecycle decision..."
            />
          </Field>
          {decisionTarget?.decision === "APPROVED" ? (
            <Field label="Issuer confirmation reference (optional)">
              <Input
                value={issuerConfRef}
                onChange={(e) => setIssuerConfRef(e.target.value)}
                placeholder="e.g. LIF-ISS-2026-0041"
              />
            </Field>
          ) : null}
        </div>
      </DetailDrawer>
    </>
  );
}
