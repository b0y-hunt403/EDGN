"use client";

import { useState } from "react";
import { ShieldCheck, SlidersHorizontal, UserRoundCog, Users } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { useDemo } from "@/store/demo-store";
import { cn } from "@/lib/utils";

const PERMISSION_MODULES: { label: string; actions: string[] }[] = [
  { label: "Guarantee requests", actions: ["create", "read", "update", "review", "approve", "sign"] },
  { label: "Applications", actions: ["create", "read", "update", "delete", "review", "approve", "return"] },
  { label: "Documents", actions: ["create", "read", "update", "verify"] },
  { label: "Users & roles", actions: ["create", "read", "update", "delete", "manage"] },
  { label: "Branches & recipients", actions: ["create", "read", "update", "delete"] },
  { label: "Approval matrix & SLA", actions: ["create", "read", "update", "delete"] },
];

export function BankRolesPage() {
  const { bankRoles } = useDemo();
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);

  const visibleRoles = selectedRoleId
    ? bankRoles.filter((role) => role.id === selectedRoleId)
    : bankRoles;

  return (
    <div className="space-y-6">
      <PageHeader title="Roles & Permissions" />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Defined roles" value={String(bankRoles.length)} icon={UserRoundCog} tone="navy" />
        <StatCard
          label="Assigned users"
          value={String(bankRoles.reduce((sum, role) => sum + role.userCount, 0))}
          icon={Users}
          tone="teal"
        />
        <StatCard label="Segregation" value="Enforced" icon={ShieldCheck} tone="amber" helper="Maker ≠ checker ≠ approver" />
        <StatCard label="Modules secured" value={String(PERMISSION_MODULES.length)} icon={SlidersHorizontal} tone="navy" />
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        {bankRoles.map((role) => {
          const isSelected = selectedRoleId === role.id;
          return (
            <button
              key={role.id}
              type="button"
              onClick={() => setSelectedRoleId(isSelected ? null : role.id)}
              className="text-left"
            >
              <Card
                className={cn(
                  "h-full transition hover:border-[#093566]/40",
                  isSelected && "border-[#093566] ring-1 ring-[#093566]/20",
                )}
              >
                <CardContent className="p-6">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{role.name}</p>
                      <p className="mt-0.5 text-[11px] font-medium text-slate-400">{role.id}</p>
                    </div>
                    <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600">
                      {role.userCount} users
                    </span>
                  </div>
                  <p className="mt-3 text-sm leading-6 text-slate-600">{role.description}</p>
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {role.permissions.map((permission) => (
                      <span
                        key={permission}
                        className="rounded-md bg-[#093566]/10 px-2 py-0.5 text-[11px] font-semibold text-[#093566]"
                      >
                        {permission}
                      </span>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </button>
          );
        })}
      </div>

      <Card>
        <CardHeader
          title="Permission matrix"
          action={
            selectedRoleId ? (
              <Button size="sm" variant="outline" onClick={() => setSelectedRoleId(null)}>
                Show all roles
              </Button>
            ) : undefined
          }
        />
        <CardContent className="p-0">
          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left">
              <thead>
                <tr className="border-y border-slate-200 bg-slate-50/90">
                  <th className="px-4 py-3 text-[10px] font-bold uppercase tracking-[0.09em] text-slate-500">
                    Module
                  </th>
                  {visibleRoles.map((role) => (
                    <th
                      key={role.id}
                      className="px-4 py-3 text-center text-[10px] font-bold uppercase tracking-[0.09em] text-slate-500"
                    >
                      {role.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {PERMISSION_MODULES.map((module) => (
                  <tr key={module.label} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 text-sm font-semibold text-slate-800">{module.label}</td>
                    {visibleRoles.map((role) => {
                      const granted = module.actions.filter(
                        (action) =>
                          role.permissions.includes(action) ||
                          role.permissions.includes("manage"),
                      );
                      return (
                        <td key={role.id} className="px-4 py-3 text-center">
                          <span className="inline-flex flex-wrap items-center justify-center gap-1">
                            {granted.length > 0 ? (
                              granted.map((action) => (
                                <span
                                  key={action}
                                  className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700"
                                >
                                  {action}
                                </span>
                              ))
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}