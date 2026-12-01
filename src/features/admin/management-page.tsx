"use client";

import { useMemo, useState } from "react";
import { Check, Eye, Plus, Power, ShieldAlert, XCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form-controls";
import { PageHeader } from "@/components/shared/page-header";
import { SearchAndFilterBar } from "@/components/shared/search-filter-bar";
import { DataTable, type DataColumn } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/ui/status-badge";
import { DetailDrawer } from "@/components/shared/detail-drawer";
import { EmptyState } from "@/components/shared/states";
import { useDemo } from "@/store/demo-store";
import { hasPermission } from "@/config/permissions";
import { formatMoney } from "@/lib/utils";
import type { ManagementCell } from "@/types";

type ManagementRow = Record<string, ManagementCell>;

interface DatasetMeta {
  title: string;
  primaryAction: string;
  columns: Array<{ key: string; label: string }>;
  rows: ManagementRow[];
}

export function ManagementPage({ datasetKey }: { datasetKey: string }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<ManagementRow | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newScope, setNewScope] = useState("verify:read,guarantees:read");
  const {
    role,
    liveInstitutions,
    activeIssuers,
    bankUsers,
    bankRoles,
    bankBranches,
    products,
    approvalMatrices,
    slaRules,
    apiClients,
    notifications,
    auditLogs,
    approveInstitution,
    createApiClient,
    revokeApiClient,
    busyAction,
    addToast,
  } = useDemo();

  const effectiveDataset = useMemo<DatasetMeta>(() => {
    switch (datasetKey) {
      case "organizations":
        return {
          title: "Organizations & onboarding",
          primaryAction: "Onboard via /signup",
          columns: [
            { key: "name", label: "Legal name" },
            { key: "code", label: "Code" },
            { key: "type", label: "Type" },
            { key: "tin", label: "TIN / Reg" },
            { key: "location", label: "Location" },
            { key: "status", label: "Status" },
          ],
          rows: liveInstitutions.map((inst) => ({
            id: inst.id,
            name: inst.legal_name,
            code: inst.code,
            type: inst.institution_type.replaceAll("_", " "),
            tin: inst.tin || inst.registration_number || "—",
            location: [inst.city, inst.region].filter(Boolean).join(", ") || "Ethiopia",
            status:
              inst.status === "ACTIVE"
                ? "Active"
                : inst.status === "PENDING_VERIFICATION"
                  ? "Pending review"
                  : inst.status,
            rawStatus: inst.status,
          })),
        };
      case "banks":
        return {
          title: "Participating issuing banks",
          primaryAction: "Register issuer",
          columns: [
            { key: "name", label: "Bank" },
            { key: "code", label: "Code" },
            { key: "tin", label: "TIN" },
            { key: "location", label: "Headquarters" },
            { key: "status", label: "Status" },
          ],
          rows: activeIssuers.map((inst) => ({
            id: inst.id,
            name: inst.legal_name,
            code: inst.code,
            tin: inst.tin || "—",
            location: [inst.city, inst.region].filter(Boolean).join(", ") || "Addis Ababa",
            status: inst.status === "ACTIVE" ? "Active" : inst.status,
          })),
        };
      case "users":
        return {
          title: "Institutional users",
          primaryAction: "Invite user",
          columns: [
            { key: "name", label: "Name" },
            { key: "email", label: "Email" },
            { key: "role", label: "Role" },
            { key: "status", label: "Status" },
            { key: "lastLogin", label: "Last login" },
          ],
          rows: bankUsers.map((u) => ({
            id: u.id,
            name: u.fullName,
            email: u.email,
            role: u.role.toUpperCase(),
            status: u.status,
            lastLogin: u.lastLogin,
          })),
        };
      case "roles":
        return {
          title: "Platform & bank roles",
          primaryAction: "Role policy",
          columns: [
            { key: "name", label: "Role" },
            { key: "code", label: "Code" },
            { key: "users", label: "Users" },
            { key: "permissions", label: "Permissions" },
          ],
          rows: bankRoles.map((r) => ({
            id: r.id,
            name: r.name,
            code: r.id,
            users: r.userCount,
            permissions: r.permissions.join(", "),
          })),
        };
      case "branches":
        return {
          title: "Bank branches",
          primaryAction: "Create branch",
          columns: [
            { key: "name", label: "Branch" },
            { key: "code", label: "Code" },
            { key: "city", label: "City" },
            { key: "manager", label: "Manager" },
            { key: "status", label: "Status" },
          ],
          rows: bankBranches.map((b) => ({
            id: b.id,
            name: b.name,
            code: b.code,
            city: `${b.city}, ${b.region}`,
            manager: b.manager,
            status: b.status,
          })),
        };
      case "guarantee-types":
        return {
          title: "Guarantee products",
          primaryAction: "Product catalog",
          columns: [
            { key: "name", label: "Product" },
            { key: "code", label: "Code" },
            { key: "category", label: "Category" },
            { key: "currency", label: "Currency" },
            { key: "status", label: "Status" },
          ],
          rows: products.map((p) => ({
            id: p.id,
            name: p.name,
            code: p.code,
            category: p.category,
            currency: p.default_currency || "ETB",
            status: p.status === "ACTIVE" ? "Active" : p.status,
          })),
        };
      case "approvals":
        return {
          title: "Approval matrices",
          primaryAction: "Create matrix band",
          columns: [
            { key: "type", label: "Guarantee type" },
            { key: "range", label: "Amount band" },
            { key: "stages", label: "Required stages" },
            { key: "status", label: "Status" },
          ],
          rows: approvalMatrices.map((m) => ({
            id: m.id,
            type: m.guaranteeType,
            range: `${formatMoney(m.minAmount)} – ${formatMoney(m.maxAmount)}`,
            stages: `${m.makerRole} → ${m.checkerRole} → ${m.approverRole}`,
            status: m.status,
          })),
        };
      case "sla":
        return {
          title: "SLA policies",
          primaryAction: "Create SLA rule",
          columns: [
            { key: "name", label: "Policy" },
            { key: "stage", label: "Stage" },
            { key: "target", label: "Target" },
            { key: "escalation", label: "Escalation" },
            { key: "status", label: "Status" },
          ],
          rows: slaRules.map((s) => ({
            id: s.id,
            name: s.name,
            stage: s.stage,
            target: `${s.targetHours}h`,
            escalation: s.notifyRoles.join(", "),
            status: s.status,
          })),
        };
      case "api-clients":
        return {
          title: "Service API clients",
          primaryAction: "Create API client",
          columns: [
            { key: "name", label: "Client name" },
            { key: "clientId", label: "Client ID" },
            { key: "scopes", label: "Scopes" },
            { key: "rateLimit", label: "Rate limit" },
            { key: "status", label: "Status" },
          ],
          rows: apiClients.map((c) => ({
            id: c.id,
            name: c.name,
            clientId: c.clientId,
            scopes: c.scopes.join(", "),
            rateLimit: `${c.rateLimitRpm} rpm`,
            status: c.status,
          })),
        };
      case "notifications":
        return {
          title: "Notification dispatches",
          primaryAction: "Notification policy",
          columns: [
            { key: "title", label: "Event" },
            { key: "category", label: "Category" },
            { key: "time", label: "Timestamp" },
            { key: "status", label: "State" },
          ],
          rows: notifications.map((n) => ({
            id: n.id,
            title: n.title,
            category: n.category,
            time: n.time,
            status: n.read ? "Read" : "Unread",
          })),
        };
      case "fraud":
        return {
          title: "Security & denied access events",
          primaryAction: "Security monitor",
          columns: [
            { key: "action", label: "Event" },
            { key: "actor", label: "Actor" },
            { key: "target", label: "Target" },
            { key: "timestamp", label: "Timestamp" },
            { key: "status", label: "Outcome" },
          ],
          rows: auditLogs
            .filter((e) => e.result !== "Success" || e.action.includes("QUARANTIN") || e.action.includes("LOCK"))
            .map((e) => ({
              id: e.id,
              action: e.action,
              actor: e.actor,
              target: e.target,
              timestamp: e.timestamp,
              status: e.result,
            })),
        };
      default:
        return {
          title: datasetKey.replaceAll("-", " ").replace(/\b\w/g, (m) => m.toUpperCase()),
          primaryAction: "Add rule",
          columns: [
            { key: "name", label: "Policy / Rule" },
            { key: "scope", label: "Scope" },
            { key: "status", label: "Status" },
          ],
          rows: products.map((p) => ({
            id: p.id,
            name: `${p.name} (${p.code})`,
            scope: p.category,
            status: p.status === "ACTIVE" ? "Active" : p.status,
          })),
        };
    }
  }, [
    activeIssuers,
    apiClients,
    approvalMatrices,
    auditLogs,
    bankBranches,
    bankRoles,
    bankUsers,
    datasetKey,
    liveInstitutions,
    notifications,
    products,
    slaRules,
  ]);

  const moduleKey =
    datasetKey === "branches"
      ? "branches"
      : datasetKey === "approvals"
        ? "approvalMatrix"
        : datasetKey === "sla"
          ? "slaRules"
          : datasetKey;

  const canCreate =
    datasetKey === "api-clients"
      ? role === "super-admin" || role === "bank-admin"
      : hasPermission(role, moduleKey, "create");

  const rows = useMemo(
    () =>
      effectiveDataset.rows.filter((row) =>
        Object.values(row)
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase()),
      ),
    [effectiveDataset.rows, query],
  );

  const columns: DataColumn<ManagementRow>[] = effectiveDataset.columns.map((column) => ({
    key: column.key,
    header: column.label,
    render: (row) => {
      const value = row[column.key];
      if (column.key === "status" || column.key === "severity") {
        return <StatusBadge status={String(value)} label={String(value)} />;
      }
      return (
        <span
          className={
            column === effectiveDataset.columns[0]
              ? "font-semibold text-slate-800"
              : "text-slate-600"
          }
        >
          {String(value ?? "—")}
        </span>
      );
    },
  }));

  const handleCreate = async () => {
    if (datasetKey === "api-clients" && newName.trim()) {
      const created = await createApiClient({
        name: newName.trim(),
        scopes: newScope
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      });
      if (created?.clientSecret) {
        addToast(
          "Copy API secret now",
          `Client ID: ${created.clientId} · Secret: ${created.clientSecret}`,
          "info",
        );
      }
      setCreateOpen(false);
      setNewName("");
    }
  };

  return (
    <>
      <PageHeader
        title={effectiveDataset.title}
        actions={
          canCreate && datasetKey === "api-clients" ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" />
              {effectiveDataset.primaryAction}
            </Button>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C7D9EC] bg-[#EEF4FA] px-3 py-1.5 text-xs font-semibold text-[#093566]">
              <Eye className="size-3.5" />
              Live PostgreSQL Ledger
            </span>
          )
        }
      />

      {!canCreate ? (
        <div className="mb-5 flex items-center gap-3 rounded-xl border border-[#C7D9EC] bg-[#EEF4FA] px-4 py-3 text-xs text-[#07182C]">
          <ShieldAlert className="size-4 shrink-0 text-[#093566]" />
          <span>
            Supervisory governance ledger — {effectiveDataset.title.toLowerCase()} synchronized directly from NGELP PostgreSQL.
          </span>
        </div>
      ) : null}

      <Card className="overflow-hidden">
        <SearchAndFilterBar
          query={query}
          onQueryChange={setQuery}
          placeholder={"Search " + effectiveDataset.title.toLowerCase()}
        />
        <DataTable
          rows={rows}
          columns={columns}
          getRowKey={(row) => String(row.id ?? row[effectiveDataset.columns[0].key])}
          onRowClick={(row) => setSelected(row)}
          empty={<EmptyState />}
        />
        <div className="border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500">
          {rows.length} live records
        </div>
      </Card>

      <DetailDrawer
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected ? String(selected[effectiveDataset.columns[0].key]) : ""}
        description={"Record details · " + effectiveDataset.title}
        footer={
          datasetKey === "organizations" && selected?.id ? (
            <>
              {String(selected.rawStatus) !== "ACTIVE" ? (
                <Button
                  loading={busyAction === "inst-" + String(selected.id)}
                  onClick={() =>
                    void approveInstitution(
                      String(selected.id),
                      "ACTIVE",
                      "Verified and activated by Platform Operator",
                    ).then(() => {
                      setSelected((cur) =>
                        cur ? { ...cur, status: "Active", rawStatus: "ACTIVE" } : null,
                      );
                    })
                  }
                >
                  <Check className="size-4" />
                  Approve &amp; Activate
                </Button>
              ) : (
                <Button
                  variant="outline"
                  loading={busyAction === "inst-" + String(selected.id)}
                  onClick={() =>
                    void approveInstitution(
                      String(selected.id),
                      "SUSPENDED",
                      "Suspended by Platform Operator",
                    ).then(() => {
                      setSelected((cur) =>
                        cur ? { ...cur, status: "SUSPENDED", rawStatus: "SUSPENDED" } : null,
                      );
                    })
                  }
                >
                  <Power className="size-4" />
                  Suspend
                </Button>
              )}
            </>
          ) : datasetKey === "api-clients" && selected?.id && String(selected.status) === "ACTIVE" ? (
            <Button
              variant="outline"
              loading={busyAction === "revoke-api-client-" + String(selected.id)}
              onClick={() =>
                void revokeApiClient(String(selected.id)).then(() => setSelected(null))
              }
            >
              <XCircle className="size-4" />
              Revoke API client
            </Button>
          ) : null
        }
      >
        <dl className="space-y-4">
          {selected
            ? Object.entries(selected).map(([key, value]) => (
                <div key={key} className="rounded-lg border border-slate-200 p-4">
                  <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {key.replaceAll("-", " ").replaceAll("_", " ")}
                  </dt>
                  <dd className="mt-1.5 text-sm font-semibold text-slate-800">
                    {String(value)}
                  </dd>
                </div>
              ))
            : null}
        </dl>
      </DetailDrawer>

      <DetailDrawer
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={effectiveDataset.primaryAction}
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button disabled={!newName.trim()} loading={busyAction === "create-api-client"} onClick={() => void handleCreate()}>
              Create client
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Client application name" required>
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. eGP Verification Connector"
            />
          </Field>
          <Field label="Scopes (comma separated)">
            <Input
              value={newScope}
              onChange={(e) => setNewScope(e.target.value)}
              placeholder="verify:read,guarantees:read"
            />
          </Field>
        </div>
      </DetailDrawer>
    </>
  );
}
