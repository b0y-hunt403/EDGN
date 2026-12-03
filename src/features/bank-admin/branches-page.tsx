"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  FileKey2,
  KeyRound,
  Landmark,
  Network,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { SearchAndFilterBar } from "@/components/shared/search-filter-bar";
import { DataTable, type DataColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/states";
import { StatusBadge } from "@/components/ui/status-badge";
import { DetailDrawer } from "@/components/shared/detail-drawer";
import { Tabs } from "@/components/ui/tabs";
import { Field, Input, Select, Textarea } from "@/components/ui/form-controls";
import { ApiClient } from "@/lib/api-client";
import { config } from "@/config/runtime";
import { currentAccessToken } from "@/services/auth.service";
import { useDemo } from "@/store/demo-store";
import type { BankBranch } from "@/types";

type EditorState = { mode: "create" } | { mode: "edit"; branch: BankBranch } | null;

interface BranchCertificate {
  id: string;
  institutionId: string;
  institutionName?: string | null;
  branchId: string | null;
  branchName?: string | null;
  subjectDn: string;
  serialNumber: string;
  issuerDn?: string | null;
  fingerprintSha256: string;
  validFrom?: string | null;
  validTo?: string | null;
  status: string;
  certificateType: string;
  algorithm?: string | null;
  signingIdentity?: string | null;
  renewalOfCertificateId?: string | null;
  providerName: string;
  providerMode: string;
  hasCertificatePem: boolean;
  revokedAt?: string | null;
  revocationReason?: string | null;
  expiringSoon?: boolean;
  createdAt: string;
}

interface CertificateDetail extends BranchCertificate {
  renewalChain?: BranchCertificate[];
  auditHistory?: Array<{
    id: string;
    action: string;
    actor_email: string;
    detail: string;
    previous_state: string | null;
    resulting_state: string | null;
    created_at: string;
  }>;
}

interface ProviderStatusResponse {
  configuredMode: string;
  providerName: string;
  insaPkiIntegration: {
    adapterReady: boolean;
    liveConnected: boolean;
    status: string;
    crlOcspSupported: boolean;
    crlOcspLiveAvailable: boolean;
    notice: string;
  };
  privateKeyPolicy: string;
}

function formatIsoDate(value?: string | null): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function BankBranchesPage({ initialTab = "branches" }: { initialTab?: "branches" | "certificates" }) {
  const {
    role,
    currentUser,
    myInstitution,
    bankBranches,
    createBranch,
    updateBranch,
    busyAction,
    addToast,
  } = useDemo();

  const [activeTab, setActiveTab] = useState<string>(initialTab);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [editor, setEditor] = useState<EditorState>(null);
  const [form, setForm] = useState({
    name: "",
    code: "",
    region: "Addis Ababa",
    city: "",
    manager: "",
    phone: "",
  });

  const [certificates, setCertificates] = useState<BranchCertificate[]>([]);
  const [providerStatus, setProviderStatus] = useState<ProviderStatusResponse | null>(null);
  const [selectedBranchFilter, setSelectedBranchFilter] = useState("ALL");
  const [certLoading, setCertLoading] = useState(false);
  const [certBusy, setCertBusy] = useState<string | null>(null);

  const [certDrawerOpen, setCertDrawerOpen] = useState(false);
  const [renewingCertId, setRenewingCertId] = useState<string | null>(null);
  const [certForm, setCertForm] = useState({
    branchId: "",
    signingIdentity: "",
    certificateType: "SIGNING" as "SIGNING" | "AUTHENTICATION" | "ENCRYPTION" | "SEAL",
    algorithm: "RSA-SHA256",
    subjectDn: "",
    issuerDn: "",
    serialNumber: "",
    fingerprintSha256: "",
    validFrom: new Date().toISOString().slice(0, 10),
    validTo: "",
    providerName: "INSA PKI Adapter (Pending Live Config)",
    providerMode: "MANUAL" as "MANUAL" | "SANDBOX" | "PRODUCTION",
    certificatePem: "",
  });

  const [inspectCert, setInspectCert] = useState<CertificateDetail | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<BranchCertificate | null>(null);
  const [revokeReason, setRevokeReason] = useState("");

  const canManageCerts = ["bank-admin", "super-admin"].includes(role);

  const client = useMemo(
    () =>
      new ApiClient({
        baseUrl: config.apiBaseUrl,
        getToken: currentAccessToken,
      }),
    [],
  );

  const loadPkiData = useCallback(async () => {
    setCertLoading(true);
    try {
      const branchQuery =
        selectedBranchFilter !== "ALL" && selectedBranchFilter !== "INSTITUTION"
          ? `?branchId=${encodeURIComponent(selectedBranchFilter)}`
          : "";
      const [certsRes, provRes] = await Promise.all([
        client.get<{ content: BranchCertificate[] }>(`/api/v1/signatures/certificates${branchQuery}`),
        client.get<ProviderStatusResponse>("/api/v1/signatures/provider-status"),
      ]);
      setCertificates(certsRes.content ?? []);
      setProviderStatus(provRes);
    } catch {
      setCertificates([]);
    } finally {
      setCertLoading(false);
    }
  }, [client, selectedBranchFilter]);

  useEffect(() => {
    void loadPkiData();
  }, [loadPkiData]);

  const openCreate = () => {
    setForm({ name: "", code: "", region: "Addis Ababa", city: "", manager: "", phone: "" });
    setEditor({ mode: "create" });
  };

  const openEdit = (branch: BankBranch) => {
    setForm({
      name: branch.name,
      code: branch.code,
      region: branch.region,
      city: branch.city,
      manager: branch.manager,
      phone: branch.phone,
    });
    setEditor({ mode: "edit", branch });
  };

  const saveBranch = () => {
    if (!form.name || !form.code || !form.city) return;
    if (editor?.mode === "edit") {
      void updateBranch(editor.branch.id, form);
    } else {
      void createBranch({
        ...form,
        bankId: myInstitution?.id ?? "bk-cbe",
        status: "Active",
      });
    }
    setEditor(null);
  };

  const toggleStatus = (branch: BankBranch) =>
    void updateBranch(branch.id, {
      status: branch.status === "Active" ? "Inactive" : "Active",
    });

  const openRegisterCert = (presetBranchId = "", renewFrom?: BranchCertificate) => {
    setRenewingCertId(renewFrom?.id ?? null);
    setCertForm({
      branchId: renewFrom?.branchId ?? presetBranchId,
      signingIdentity: renewFrom?.signingIdentity ?? "",
      certificateType:
        (renewFrom?.certificateType as "SIGNING" | "AUTHENTICATION" | "ENCRYPTION" | "SEAL") ??
        "SIGNING",
      algorithm: renewFrom?.algorithm ?? "RSA-SHA256",
      subjectDn: renewFrom?.subjectDn ?? "",
      issuerDn: renewFrom?.issuerDn ?? "",
      serialNumber: "",
      fingerprintSha256: "",
      validFrom: new Date().toISOString().slice(0, 10),
      validTo: "",
      providerName: renewFrom?.providerName ?? "INSA PKI Adapter (Pending Live Config)",
      providerMode: (renewFrom?.providerMode as "MANUAL" | "SANDBOX" | "PRODUCTION") ?? "MANUAL",
      certificatePem: "",
    });
    setCertDrawerOpen(true);
  };

  const submitCertificate = async () => {
    setCertBusy("register");
    try {
      await client.post("/api/v1/signatures/certificates", {
        branchId: certForm.branchId || undefined,
        signingIdentity: certForm.signingIdentity || undefined,
        certificateType: certForm.certificateType,
        algorithm: certForm.algorithm || undefined,
        renewalOfCertificateId: renewingCertId || undefined,
        subjectDn: certForm.subjectDn,
        issuerDn: certForm.issuerDn || undefined,
        serialNumber: certForm.serialNumber,
        fingerprintSha256: certForm.fingerprintSha256.trim(),
        validFrom: certForm.validFrom || undefined,
        validTo: certForm.validTo || undefined,
        providerName: certForm.providerName,
        providerMode: certForm.providerMode,
        certificatePem: certForm.certificatePem || undefined,
      });
      addToast(
        renewingCertId ? "Certificate renewed" : "Certificate registered",
        "Branch signing certificate metadata saved and audited.",
      );
      setCertDrawerOpen(false);
      await loadPkiData();
    } catch (cause) {
      addToast(
        "Certificate registration failed",
        cause instanceof Error ? cause.message : "Could not register certificate.",
        "danger",
      );
    } finally {
      setCertBusy(null);
    }
  };

  const validateCert = async (cert: BranchCertificate) => {
    setCertBusy(`validate-${cert.id}`);
    try {
      const res = await client.post<{
        certificate: BranchCertificate;
        validation: { valid: boolean; reason?: string; status: string };
      }>(`/api/v1/signatures/certificates/${encodeURIComponent(cert.id)}/validate`, {});
      addToast(
        res.validation.valid ? "Certificate validated" : "Validation issue detected",
        res.validation.reason ?? `Status: ${res.validation.status}`,
        res.validation.valid ? "success" : "danger",
      );
      await loadPkiData();
    } catch (cause) {
      addToast(
        "Validation failed",
        cause instanceof Error ? cause.message : "Could not validate certificate.",
        "danger",
      );
    } finally {
      setCertBusy(null);
    }
  };

  const toggleCertSuspension = async (cert: BranchCertificate) => {
    const nextStatus = cert.status === "SUSPENDED" ? "ACTIVE" : "SUSPENDED";
    setCertBusy(`status-${cert.id}`);
    try {
      await client.patch(`/api/v1/signatures/certificates/${encodeURIComponent(cert.id)}/status`, {
        status: nextStatus,
        reason:
          nextStatus === "SUSPENDED"
            ? "Temporarily suspended by Institution Admin"
            : "Reactivated by Institution Admin",
      });
      addToast("Certificate status updated", `${cert.serialNumber} is now ${nextStatus}.`);
      await loadPkiData();
    } catch (cause) {
      addToast(
        "Status update failed",
        cause instanceof Error ? cause.message : "Could not update certificate status.",
        "danger",
      );
    } finally {
      setCertBusy(null);
    }
  };

  const submitRevoke = async () => {
    if (!revokeTarget || revokeReason.trim().length < 5) return;
    setCertBusy(`revoke-${revokeTarget.id}`);
    try {
      await client.patch(
        `/api/v1/signatures/certificates/${encodeURIComponent(revokeTarget.id)}/revoke`,
        { reason: revokeReason.trim() },
      );
      addToast("Certificate revoked", `${revokeTarget.serialNumber} permanently revoked.`);
      setRevokeTarget(null);
      setRevokeReason("");
      await loadPkiData();
    } catch (cause) {
      addToast(
        "Revocation failed",
        cause instanceof Error ? cause.message : "Could not revoke certificate.",
        "danger",
      );
    } finally {
      setCertBusy(null);
    }
  };

  const openInspectCert = async (cert: BranchCertificate) => {
    setInspectCert(cert);
    try {
      const detail = await client.get<CertificateDetail>(
        `/api/v1/signatures/certificates/${encodeURIComponent(cert.id)}`,
      );
      setInspectCert(detail);
    } catch {
    }
  };

  const rows = useMemo(() => {
    const needle = query.toLowerCase();
    return bankBranches.filter(
      (item) =>
        (statusFilter === "all" || item.status === statusFilter) &&
        [item.name, item.code, item.city, item.region, item.manager]
          .join(" ")
          .toLowerCase()
          .includes(needle),
    );
  }, [bankBranches, query, statusFilter]);

  const certByBranch = useMemo(() => {
    const map = new Map<string, BranchCertificate[]>();
    for (const cert of certificates) {
      const key = cert.branchId ?? "INSTITUTION";
      const arr = map.get(key) ?? [];
      arr.push(cert);
      map.set(key, arr);
    }
    return map;
  }, [certificates]);

  const filteredCerts = useMemo(() => {
    if (selectedBranchFilter === "INSTITUTION") {
      return certificates.filter((c) => !c.branchId);
    }
    return certificates;
  }, [certificates, selectedBranchFilter]);

  const expiringOrAlertCerts = certificates.filter((c) =>
    ["EXPIRING_SOON", "EXPIRED", "REVOKED", "FAILED_VALIDATION"].includes(c.status),
  );

  const institutionLabel = myInstitution
    ? `${myInstitution.legal_name} (${myInstitution.code})`
    : currentUser.organization;

  const branchColumns: DataColumn<BankBranch>[] = [
    {
      key: "branch",
      header: "Branch",
      render: (item) => (
        <div>
          <div className="flex items-center gap-2">
            <p className="font-semibold text-slate-800">{item.name}</p>
            <StatusBadge status={item.status} />
          </div>
          <p className="mt-0.5 font-mono text-[11px] text-slate-400">{item.code}</p>
        </div>
      ),
    },
    {
      key: "location",
      header: "Location",
      render: (item) => (
        <span className="text-xs text-slate-600">
          {item.city}, {item.region}
        </span>
      ),
    },
    {
      key: "manager",
      header: "Manager",
      render: (item) => (
        <div>
          <p className="text-xs font-medium text-slate-700">{item.manager}</p>
          <p className="mt-0.5 text-[11px] text-slate-400">{item.phone}</p>
        </div>
      ),
    },
    {
      key: "pki",
      header: "Signing Certificate",
      render: (item) => {
        const list = certByBranch.get(item.id) ?? [];
        const primary = list[0];
        if (!primary) {
          return <StatusBadge status="NOT_CONFIGURED" label="Not configured" />;
        }
        return (
          <div className="space-y-0.5">
            <StatusBadge status={primary.status} />
            <p className="font-mono text-[10.5px] text-slate-500">
              {primary.serialNumber} · {list.length} cert(s)
            </p>
          </div>
        );
      },
    },
    {
      key: "actions",
      header: "Actions",
      render: (item) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSelectedBranchFilter(item.id);
              setActiveTab("certificates");
            }}
          >
            <KeyRound className="size-3.5" />
            PKI
          </Button>
          <Button variant="ghost" size="sm" onClick={() => openEdit(item)}>
            Edit
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => toggleStatus(item)}
            className={
              item.status === "Active"
                ? "text-rose-700 hover:bg-rose-50"
                : "text-emerald-700 hover:bg-emerald-50"
            }
          >
            {item.status === "Active" ? "Deactivate" : "Activate"}
          </Button>
        </div>
      ),
    },
  ];

  const certColumns: DataColumn<BranchCertificate>[] = [
    {
      key: "subject",
      header: "Certificate & Identity",
      render: (item) => (
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-semibold text-[#07182C]">{item.subjectDn}</p>
            <StatusBadge status={item.status} />
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {item.branchName ?? "Institution-wide"} ·{" "}
            {item.signingIdentity ? `Signer: ${item.signingIdentity}` : item.certificateType}
          </p>
        </div>
      ),
    },
    {
      key: "issuer",
      header: "Issuer & Serial",
      render: (item) => (
        <div>
          <p className="text-xs text-slate-700">{item.issuerDn ?? item.providerName}</p>
          <p className="mt-0.5 font-mono text-[11px] text-slate-400">
            SN: {item.serialNumber} · {item.algorithm ?? "RSA-SHA256"}
          </p>
        </div>
      ),
    },
    {
      key: "validity",
      header: "Validity & Fingerprint",
      render: (item) => (
        <div>
          <p className="text-xs text-slate-700">
            {formatIsoDate(item.validFrom)} → {formatIsoDate(item.validTo)}
          </p>
          <p className="mt-0.5 font-mono text-[10.5px] text-slate-400">
            SHA-256: {item.fingerprintSha256.slice(0, 16)}…
          </p>
        </div>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      render: (item) => (
        <div className="flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          <Button size="sm" variant="ghost" onClick={() => void openInspectCert(item)}>
            Details
          </Button>
          <Button
            size="sm"
            variant="outline"
            loading={certBusy === `validate-${item.id}`}
            onClick={() => void validateCert(item)}
          >
            Validate
          </Button>
          {canManageCerts && item.status !== "REVOKED" && item.status !== "REPLACED" ? (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => openRegisterCert(item.branchId ?? "", item)}
              >
                Renew
              </Button>
              <Button
                size="sm"
                variant="outline"
                loading={certBusy === `status-${item.id}`}
                onClick={() => void toggleCertSuspension(item)}
              >
                {item.status === "SUSPENDED" ? "Reactivate" : "Suspend"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="text-rose-700 hover:bg-rose-50"
                onClick={() => {
                  setRevokeTarget(item);
                  setRevokeReason("");
                }}
              >
                Revoke
              </Button>
            </>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Branch Management & Digital Signing Certificates"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canManageCerts ? (
              <Button variant="outline" onClick={() => openRegisterCert()}>
                <KeyRound className="size-4" />
                Register certificate
              </Button>
            ) : null}
            <Button onClick={openCreate}>
              <Plus className="size-4" />
              Add branch
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total branches" value={String(bankBranches.length)} icon={Network} tone="navy" />
        <StatCard
          label="Active branches"
          value={String(bankBranches.filter((b) => b.status === "Active").length)}
          icon={Landmark}
          tone="teal"
        />
        <StatCard
          label="Active certificates"
          value={String(certificates.filter((c) => c.status === "ACTIVE").length)}
          icon={FileKey2}
          tone="teal"
          helper={`${certificates.length} total registered`}
        />
        <StatCard
          label="Institution"
          value={institutionLabel}
          icon={Building2}
          tone="amber"
          helper="Tenant-isolated configuration"
        />
      </div>

      <Tabs
        value={activeTab}
        onValueChange={setActiveTab}
        tabs={[
          { value: "branches", label: `Branch Directory (${bankBranches.length})` },
          { value: "certificates", label: `Signing Certificates & PKI (${certificates.length})` },
        ]}
      />

      {activeTab === "branches" ? (
        <Card className="overflow-hidden">
          <SearchAndFilterBar
            query={query}
            onQueryChange={setQuery}
            filters={[
              {
                ariaLabel: "Branch status",
                value: statusFilter,
                onChange: setStatusFilter,
                options: [
                  { label: "All statuses", value: "all" },
                  { label: "Active", value: "Active" },
                  { label: "Inactive", value: "Inactive" },
                  { label: "Under review", value: "Under review" },
                ],
              },
            ]}
          />
          <DataTable
            rows={rows}
            columns={branchColumns}
            getRowKey={(item) => item.id}
            empty={<EmptyState title="No branches found" description="No branches match the current filter." />}
          />
          <div className="border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500">
            {rows.length} branches · registration, collateral custody, and branch signing scopes
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {providerStatus ? (
            <Card className="border-[#D5E1EE] bg-[#F8FAFC]">
              <CardContent className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <ShieldCheck className="size-4 text-[#093566]" />
                    <span className="text-xs font-bold text-[#07182C]">
                      PKI Provider Readiness: {providerStatus.providerName}
                    </span>
                    <StatusBadge
                      status={providerStatus.insaPkiIntegration.liveConnected ? "ACTIVE" : "NOT_CONFIGURED"}
                      label={
                        providerStatus.insaPkiIntegration.liveConnected
                          ? "INSA PKI Connected"
                          : "INSA Live Integration: Not Configured"
                      }
                    />
                  </div>
                </div>
                <Button variant="outline" size="sm" onClick={() => void loadPkiData()} loading={certLoading}>
                  <RefreshCw className="size-3.5" />
                  Refresh
                </Button>
              </CardContent>
            </Card>
          ) : null}

          {expiringOrAlertCerts.length > 0 ? (
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700" />
              <div>
                <p className="font-semibold">
                  {expiringOrAlertCerts.length} certificate(s) require attention (expiring soon, expired, revoked, or failed validation).
                </p>
                <p className="mt-0.5 text-amber-800">
                  Expired, revoked, or invalid certificates are automatically blocked from signing guarantees.
                </p>
              </div>
            </div>
          ) : null}

          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-600">Scope:</span>
                <Select
                  aria-label="Filter certificates by branch"
                  value={selectedBranchFilter}
                  onChange={(e) => setSelectedBranchFilter(e.target.value)}
                >
                  <option value="ALL">All branches & institution</option>
                  <option value="INSTITUTION">Institution-wide only</option>
                  {bankBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </Select>
              </div>
              {canManageCerts ? (
                <Button
                  size="sm"
                  onClick={() =>
                    openRegisterCert(
                      selectedBranchFilter !== "ALL" && selectedBranchFilter !== "INSTITUTION"
                        ? selectedBranchFilter
                        : "",
                    )
                  }
                >
                  <Plus className="size-3.5" />
                  Register branch certificate
                </Button>
              ) : null}
            </div>
            <DataTable
              rows={filteredCerts}
              columns={certColumns}
              getRowKey={(item) => item.id}
              onRowClick={(item) => void openInspectCert(item)}
              empty={
                <EmptyState
                  title={certLoading ? "Loading certificates..." : "No signing certificates registered"}
                  description="Register an authorized public signing certificate metadata record for a branch or institution."
                />
              }
            />
          </Card>
        </div>
      )}

      <DetailDrawer
        open={editor !== null}
        onClose={() => setEditor(null)}
        title={editor?.mode === "edit" ? "Edit branch" : "Add branch"}
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setEditor(null)}>
              Cancel
            </Button>
            <Button
              disabled={!form.name || !form.code || !form.city || busyAction !== null}
              onClick={saveBranch}
            >
              {editor?.mode === "edit" ? "Save changes" : "Create branch"}
            </Button>
          </>
        }
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Branch name" required>
            <Input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Addis Ababa Head Office"
            />
          </Field>
          <Field label="Branch code" required>
            <Input
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
              placeholder="e.g. 00-001"
            />
          </Field>
          <Field label="Region">
            <Select value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })}>
              <option value="Addis Ababa">Addis Ababa</option>
              <option value="Oromia">Oromia</option>
              <option value="Amhara">Amhara</option>
              <option value="Tigray">Tigray</option>
              <option value="SNNPR">SNNPR</option>
              <option value="Somali">Somali</option>
            </Select>
          </Field>
          <Field label="City" required>
            <Input
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              placeholder="e.g. Addis Ababa"
            />
          </Field>
          <Field label="Branch manager">
            <Input
              value={form.manager}
              onChange={(e) => setForm({ ...form, manager: e.target.value })}
              placeholder="Full name"
            />
          </Field>
          <Field label="Contact phone">
            <Input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="+251 11 000 0000"
            />
          </Field>
        </div>
      </DetailDrawer>

      <DetailDrawer
        open={certDrawerOpen}
        onClose={() => setCertDrawerOpen(false)}
        title={renewingCertId ? "Renew / Replace Branch Certificate" : "Register Signing Certificate"}
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setCertDrawerOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={certBusy === "register"}
              disabled={
                !certForm.subjectDn.trim() ||
                !certForm.serialNumber.trim() ||
                certForm.fingerprintSha256.trim().length < 16 ||
                !certForm.providerName.trim()
              }
              onClick={() => void submitCertificate()}
            >
              {renewingCertId ? "Confirm renewal" : "Register certificate"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 text-xs text-blue-900">
            <strong>Security Policy:</strong> Register only X.509 public certificate metadata or HSM/INSA key references. Never paste private keys.
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Associated Branch">
              <Select
                value={certForm.branchId}
                onChange={(e) => setCertForm({ ...certForm, branchId: e.target.value })}
              >
                <option value="">Institution-wide (Head Office)</option>
                {bankBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Authorized Signing Identity">
              <Input
                value={certForm.signingIdentity}
                onChange={(e) => setCertForm({ ...certForm, signingIdentity: e.target.value })}
                placeholder="e.g. CBE Bole Trade Guarantee Signer"
              />
            </Field>
            <Field label="Certificate Type">
              <Select
                value={certForm.certificateType}
                onChange={(e) =>
                  setCertForm({
                    ...certForm,
                    certificateType: e.target.value as typeof certForm.certificateType,
                  })
                }
              >
                <option value="SIGNING">SIGNING</option>
                <option value="SEAL">SEAL</option>
                <option value="AUTHENTICATION">AUTHENTICATION</option>
                <option value="ENCRYPTION">ENCRYPTION</option>
              </Select>
            </Field>
            <Field label="Algorithm">
              <Select
                value={certForm.algorithm}
                onChange={(e) => setCertForm({ ...certForm, algorithm: e.target.value })}
              >
                <option value="RSA-SHA256">RSA-SHA256</option>
                <option value="RSA-PSS-SHA256">RSA-PSS-SHA256</option>
                <option value="ECDSA-P256">ECDSA-P256</option>
                <option value="ECDSA-P384">ECDSA-P384</option>
              </Select>
            </Field>
            <Field label="Subject DN" required className="sm:col-span-2">
              <Input
                value={certForm.subjectDn}
                onChange={(e) => setCertForm({ ...certForm, subjectDn: e.target.value })}
                placeholder="CN=CBE Branch 01 Guarantee Signer, O=Commercial Bank of Ethiopia, C=ET"
              />
            </Field>
            <Field label="Issuer DN" className="sm:col-span-2">
              <Input
                value={certForm.issuerDn}
                onChange={(e) => setCertForm({ ...certForm, issuerDn: e.target.value })}
                placeholder="CN=INSA National Root CA, O=INSA, C=ET"
              />
            </Field>
            <Field label="Serial Number" required>
              <Input
                value={certForm.serialNumber}
                onChange={(e) => setCertForm({ ...certForm, serialNumber: e.target.value })}
                placeholder="e.g. 4A8F19C201"
              />
            </Field>
            <Field label="Provider Name" required>
              <Input
                value={certForm.providerName}
                onChange={(e) => setCertForm({ ...certForm, providerName: e.target.value })}
              />
            </Field>
            <Field label="SHA-256 Fingerprint (64 hex chars)" required className="sm:col-span-2">
              <Input
                value={certForm.fingerprintSha256}
                onChange={(e) => setCertForm({ ...certForm, fingerprintSha256: e.target.value })}
                placeholder="64-character SHA-256 hex digest"
              />
            </Field>
            <Field label="Valid From">
              <Input
                type="date"
                value={certForm.validFrom}
                onChange={(e) => setCertForm({ ...certForm, validFrom: e.target.value })}
              />
            </Field>
            <Field label="Valid To">
              <Input
                type="date"
                value={certForm.validTo}
                onChange={(e) => setCertForm({ ...certForm, validTo: e.target.value })}
              />
            </Field>
            <Field label="Provider Mode">
              <Select
                value={certForm.providerMode}
                onChange={(e) =>
                  setCertForm({
                    ...certForm,
                    providerMode: e.target.value as typeof certForm.providerMode,
                  })
                }
              >
                <option value="MANUAL">MANUAL</option>
                <option value="SANDBOX">SANDBOX</option>
                <option value="PRODUCTION">PRODUCTION</option>
              </Select>
            </Field>
            <Field label="Public X.509 PEM (Optional)" className="sm:col-span-2">
              <Textarea
                rows={4}
                value={certForm.certificatePem}
                onChange={(e) => setCertForm({ ...certForm, certificatePem: e.target.value })}
                placeholder="-----BEGIN CERTIFICATE----- ..."
              />
            </Field>
          </div>
        </div>
      </DetailDrawer>

      <DetailDrawer
        open={inspectCert !== null}
        onClose={() => setInspectCert(null)}
        title={inspectCert ? `Certificate ${inspectCert.serialNumber}` : "Certificate details"}
        description={inspectCert?.subjectDn}
        size="lg"
      >
        {inspectCert ? (
          <div className="space-y-5 text-xs">
            <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <div>
                <p className="text-slate-400">Branch & Signing Identity</p>
                <p className="mt-0.5 font-semibold text-slate-900">
                  {inspectCert.branchName ?? "Institution-wide"} ·{" "}
                  {inspectCert.signingIdentity ?? "Default Institutional Signer"}
                </p>
              </div>
              <StatusBadge status={inspectCert.status} />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-slate-400">Issuer DN</p>
                <p className="mt-1 font-medium text-slate-800">{inspectCert.issuerDn ?? "—"}</p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-slate-400">Type / Algorithm</p>
                <p className="mt-1 font-medium text-slate-800">
                  {inspectCert.certificateType} · {inspectCert.algorithm ?? "RSA-SHA256"}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-slate-400">Valid From → Valid To</p>
                <p className="mt-1 font-medium text-slate-800">
                  {formatIsoDate(inspectCert.validFrom)} → {formatIsoDate(inspectCert.validTo)}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-slate-400">Provider</p>
                <p className="mt-1 font-medium text-slate-800">
                  {inspectCert.providerName} ({inspectCert.providerMode})
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3 sm:col-span-2">
                <p className="text-slate-400">SHA-256 Fingerprint</p>
                <p className="mt-1 break-all font-mono text-[11px] text-slate-800">
                  {inspectCert.fingerprintSha256}
                </p>
              </div>
            </div>

            {inspectCert.revocationReason ? (
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-rose-900">
                <p className="font-semibold">Revocation Reason</p>
                <p className="mt-1">{inspectCert.revocationReason}</p>
              </div>
            ) : null}

            <Card>
              <CardHeader title="Certificate Audit History" />
              <CardContent className="divide-y divide-slate-100 p-0">
                {(inspectCert.auditHistory ?? []).length === 0 ? (
                  <p className="p-4 text-slate-500">No audit entries recorded yet.</p>
                ) : (
                  inspectCert.auditHistory!.map((ev) => (
                    <div key={ev.id} className="px-4 py-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-800">{ev.action}</span>
                        <span className="text-[11px] text-slate-400">{formatIsoDate(ev.created_at)}</span>
                      </div>
                      <p className="mt-1 text-slate-600">{ev.detail}</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">Actor: {ev.actor_email}</p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        ) : null}
      </DetailDrawer>

      <DetailDrawer
        open={revokeTarget !== null}
        onClose={() => setRevokeTarget(null)}
        title="Revoke Signing Certificate"
        description={revokeTarget ? `Serial ${revokeTarget.serialNumber} · ${revokeTarget.subjectDn}` : undefined}
        footer={
          <>
            <Button variant="outline" onClick={() => setRevokeTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={revokeReason.trim().length < 5}
              loading={revokeTarget ? certBusy === `revoke-${revokeTarget.id}` : false}
              onClick={() => void submitRevoke()}
            >
              <ShieldAlert className="size-4" />
              Confirm permanent revocation
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-xs leading-5 text-slate-600">
            Revoking a branch signing certificate permanently disables it from signing future guarantees. Existing verified signatures remain preserved for audit integrity.
          </p>
          <Field label="Revocation Reason" required>
            <Textarea
              rows={4}
              value={revokeReason}
              onChange={(e) => setRevokeReason(e.target.value)}
              placeholder="State the security or operational reason for revocation (min 5 characters)..."
            />
          </Field>
        </div>
      </DetailDrawer>
    </div>
  );
}
