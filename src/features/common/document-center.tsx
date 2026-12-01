"use client";

import { useMemo, useState } from "react";
import { Archive, FileCheck2, Upload } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { SearchAndFilterBar } from "@/components/shared/search-filter-bar";
import { DocumentCard } from "@/components/shared/document-card";
import { DetailDrawer } from "@/components/shared/detail-drawer";
import { Field, Input, Select } from "@/components/ui/form-controls";
import { EmptyState } from "@/components/shared/states";
import { useDemo } from "@/store/demo-store";

export function DocumentCenter() {
  const {
    documents: allDocs,
    applications,
    guarantees,
    claims,
    disputes,
    currentUser,
    uploadDocument,
    downloadDocument,
    refreshWorkspaceData,
    addToast,
  } = useDemo();
  const [query, setQuery] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [entityType, setEntityType] = useState("APPLICATION");
  const [entityId, setEntityId] = useState(applications[0]?.id ?? guarantees[0]?.id ?? "");
  const [category, setCategory] = useState("Supporting Document");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const canUpload = currentUser.roleId !== "regulator";

  const entityLabelLookup = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of applications) map.set(a.id, a.reference);
    for (const g of guarantees) map.set(g.id, g.reference);
    for (const c of claims) map.set(c.id, c.reference);
    for (const d of disputes) map.set(d.id, d.caseNumber);
    return map;
  }, [applications, guarantees, claims, disputes]);

  const filtered = useMemo(
    () =>
      allDocs.filter((doc) =>
        [
          doc.originalFilename,
          doc.category,
          doc.entityType ?? "",
          entityLabelLookup.get(doc.entityId ?? "") ?? "",
          doc.sha256Hash,
        ]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase()),
      ),
    [allDocs, entityLabelLookup, query],
  );

  const entityOptions =
    entityType === "GUARANTEE"
      ? guarantees.map((g) => ({ id: g.id, label: `${g.reference} · ${g.type}` }))
      : entityType === "CLAIM"
        ? claims.map((c) => ({ id: c.id, label: `${c.reference} · ${c.guaranteeReference}` }))
        : entityType === "DISPUTE"
          ? disputes.map((d) => ({ id: d.id, label: `${d.caseNumber} · ${d.subject}` }))
          : applications.map((a) => ({ id: a.id, label: `${a.reference} · ${a.type}` }));

  const handleUpload = async () => {
    const targetId = entityId || entityOptions[0]?.id;
    if (!selectedFile || !targetId) return;
    setUploading(true);
    try {
      await uploadDocument(selectedFile, entityType, targetId, category);
      await refreshWorkspaceData();
      addToast("Document uploaded", `${selectedFile.name} stored with SHA-256 verification.`);
      setUploadOpen(false);
      setSelectedFile(null);
    } catch (cause) {
      addToast(
        "Upload failed",
        cause instanceof Error ? cause.message : "Could not upload document.",
        "danger",
      );
    } finally {
      setUploading(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Document center"
        actions={
          canUpload ? (
            <Button onClick={() => setUploadOpen(true)}>
              <Upload className="size-4" />
              Upload document
            </Button>
          ) : undefined
        }
      />
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        {[
          ["Authorized files", String(allDocs.length), Archive],
          ["SHA-256 hashed", String(allDocs.filter((d) => Boolean(d.sha256Hash)).length), FileCheck2],
          [
            "Signed instruments",
            String(allDocs.filter((d) => d.category.toLowerCase().includes("sign")).length),
            FileCheck2,
          ],
        ].map(([label, value, Icon]) => {
          const IconComponent = Icon as typeof Archive;
          return (
            <Card key={String(label)} className="flex items-center gap-4 p-4">
              <div className="flex size-10 items-center justify-center rounded-lg bg-slate-100 text-[#093566]">
                <IconComponent className="size-5" />
              </div>
              <div>
                <p className="text-xl font-semibold text-slate-950">{String(value)}</p>
                <p className="text-xs text-slate-500">{String(label)}</p>
              </div>
            </Card>
          );
        })}
      </div>
      <Card className="overflow-hidden">
        <SearchAndFilterBar
          query={query}
          onQueryChange={setQuery}
          placeholder="Search file name, category, record ref, or SHA-256 hash"
        />
        {filtered.length ? (
          filtered.map((doc) => {
            const refLabel =
              (doc.entityId && entityLabelLookup.get(doc.entityId)) ||
              doc.entityId?.slice(0, 12) ||
              doc.id.slice(0, 12);
            return (
              <div key={doc.id}>
                <div className="border-b border-slate-100 bg-slate-50 px-4 py-2 font-mono text-[10px] font-semibold text-slate-500">
                  {doc.entityType ?? "RECORD"} · {refLabel}
                </div>
                <DocumentCard
                  document={{
                    id: doc.id,
                    name: doc.originalFilename,
                    category: `${doc.category}${doc.uploadedByName ? ` · ${doc.uploadedByName}` : ""}`,
                    size: `${Math.max(1, Math.round(doc.sizeBytes / 1024))} KB`,
                    date: doc.createdAt ? doc.createdAt.slice(0, 10) : "—",
                    status: doc.sha256Hash ? "Verified" : "Pending",
                  }}
                  onDownload={() =>
                    void downloadDocument(doc.id, doc.originalFilename).catch((err) =>
                      addToast(
                        "Download failed",
                        err instanceof Error ? err.message : "Could not download file.",
                        "danger",
                      ),
                    )
                  }
                />
              </div>
            );
          })
        ) : (
          <EmptyState
            title="No documents found"
            description="Upload supporting documents to an application, guarantee, claim, or dispute to see them here."
          />
        )}
      </Card>

      <DetailDrawer
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Upload verified document"
        footer={
          <>
            <Button variant="outline" onClick={() => setUploadOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!selectedFile || entityOptions.length === 0}
              loading={uploading}
              onClick={() => void handleUpload()}
            >
              <Upload className="size-4" />
              Upload
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Target record type">
            <Select
              value={entityType}
              onChange={(e) => {
                setEntityType(e.target.value);
                setEntityId("");
              }}
            >
              <option value="APPLICATION">Guarantee Application</option>
              <option value="GUARANTEE">Registered Guarantee</option>
              <option value="CLAIM">Guarantee Claim</option>
              <option value="DISPUTE">Dispute Case</option>
            </Select>
          </Field>
          <Field label="Target record">
            <Select
              value={entityId || entityOptions[0]?.id || ""}
              onChange={(e) => setEntityId(e.target.value)}
            >
              {entityOptions.length === 0 ? (
                <option value="">No records available</option>
              ) : (
                entityOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))
              )}
            </Select>
          </Field>
          <Field label="Document category">
            <Input value={category} onChange={(e) => setCategory(e.target.value)} />
          </Field>
          <Field label="File (PDF, PNG, JPG, DOCX, TXT)">
            <Input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.docx,.txt"
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
            />
          </Field>
        </div>
      </DetailDrawer>
    </>
  );
}
