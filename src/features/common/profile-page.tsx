"use client";

import { useEffect, useRef, useState } from "react";
import {
  BadgeCheck,
  Building2,
  Check,
  Mail,
  MapPin,
  Save,
  UserRound,
  Upload,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form-controls";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { useDemo } from "@/store/demo-store";
import { useAuth } from "@/store/auth-store";
import { authService } from "@/services/auth.service";

export function ProfilePage() {
  const { role, currentUser, myInstitution, updateMyInstitutionProfile, language, setLanguage, addToast } = useDemo();
  const { user, avatarObjectUrl, updateProfile, refreshUser } = useAuth();
  const [fullName, setFullName] = useState(user?.name ?? currentUser.name);
  const [jobTitle, setJobTitle] = useState(user?.title || currentUser.title);
  const [phone, setPhone] = useState(user?.phone ?? "+251911000006");
  const [saving, setSaving] = useState(false);
  const [instSaving, setInstSaving] = useState(false);
  const [tradingName, setTradingName] = useState(myInstitution?.trading_name ?? "");
  const [instEmail, setInstEmail] = useState(myInstitution?.contact_email ?? "");
  const [instPhone, setInstPhone] = useState(myInstitution?.contact_phone ?? "");
  const [instRegion, setInstRegion] = useState(myInstitution?.region ?? "");
  const [instCity, setInstCity] = useState(myInstitution?.city ?? "");
  const [instAddress, setInstAddress] = useState(myInstitution?.address ?? "");
  const [instLogoUrl, setInstLogoUrl] = useState(myInstitution?.logo_url ?? "");
  const [avatarBusy, setAvatarBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!myInstitution) return;
    setTradingName(myInstitution.trading_name ?? "");
    setInstEmail(myInstitution.contact_email ?? "");
    setInstPhone(myInstitution.contact_phone ?? "");
    setInstRegion(myInstitution.region ?? "");
    setInstCity(myInstitution.city ?? "");
    setInstAddress(myInstitution.address ?? "");
    setInstLogoUrl(myInstitution.logo_url ?? "");
  }, [myInstitution]);

  async function handleUpload(file: File) {
    const allowed = ["image/png", "image/jpeg", "image/webp"];
    if (!allowed.includes(file.type)) {
      addToast("Upload failed", "Profile picture must be a PNG, JPEG, or WebP image.", "danger");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      addToast("Upload failed", "Profile picture must be 5 MB or smaller.", "danger");
      return;
    }
    setAvatarBusy(true);
    try {
      await authService.uploadAvatar(file);
      await refreshUser();
      addToast("Profile picture updated", "Your new profile picture was uploaded.");
    } catch (cause) {
      addToast(
        "Upload failed",
        cause instanceof Error ? cause.message : "Could not upload the profile picture.",
        "danger",
      );
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleRemoveAvatar() {
    setAvatarBusy(true);
    try {
      await authService.removeAvatar();
      await refreshUser();
      addToast("Profile picture removed", "Your profile picture was removed.");
    } catch (cause) {
      addToast(
        "Remove failed",
        cause instanceof Error ? cause.message : "Could not remove the profile picture.",
        "danger",
      );
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      await updateProfile({ fullName, jobTitle, phone });
      addToast("Profile updated", "Your administrator/representative details were saved.");
    } catch (cause) {
      addToast(
        "Update failed",
        cause instanceof Error ? cause.message : "Could not save profile changes.",
        "danger",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveInstitution() {
    setInstSaving(true);
    try {
      await updateMyInstitutionProfile({
        tradingName: tradingName || undefined,
        contactEmail: instEmail || undefined,
        contactPhone: instPhone || undefined,
        region: instRegion || undefined,
        city: instCity || undefined,
        address: instAddress || undefined,
        logoUrl: instLogoUrl || undefined,
      });
      addToast("Institution profile updated", "Institution contact and profile details were saved.");
    } catch (cause) {
      addToast(
        "Institution update failed",
        cause instanceof Error ? cause.message : "Could not save institution profile.",
        "danger",
      );
    } finally {
      setInstSaving(false);
    }
  }

  const canEditInstitution = role === "bank-admin" && Boolean(myInstitution);
  const institutionDisplayName = myInstitution
    ? myInstitution.code && !myInstitution.legal_name.includes(`(${myInstitution.code})`)
      ? `${myInstitution.legal_name} (${myInstitution.code})`
      : myInstitution.legal_name
    : currentUser.organization;

  return (
    <>
      <PageHeader title="Profile & organization" />
      <div className="grid gap-6 xl:grid-cols-[320px_minmax(0,1fr)]">
        <Card className="h-fit">
          <CardContent className="p-6 text-center">
            <div className="mx-auto flex size-20 items-center justify-center overflow-hidden rounded-xl bg-[#093566] text-xl font-bold text-white">
              {avatarObjectUrl ? (
                <img src={avatarObjectUrl} alt={`${fullName} profile`} className="size-full object-cover" />
              ) : (
                currentUser.initials
              )}
            </div>
            <h2 className="mt-4 text-lg font-semibold text-slate-950">{fullName}</h2>
            <p className="mt-1 text-sm text-slate-500">{jobTitle}</p>
            <p className="mt-1 text-xs font-medium text-[#093566]">
              Role: {user?.roleCode ?? currentUser.roleId}
              {user?.branchName ? ` · ${user.branchName}` : ""}
            </p>
            <StatusBadge status={user?.status ?? "ACTIVE"} label="Account active" className="mt-3" />
            <div className="mt-6 space-y-3 border-t border-slate-100 pt-5 text-left">
              <p className="flex items-center gap-3 text-xs text-slate-600">
                <Building2 className="size-4 text-slate-400" />
                {institutionDisplayName}
              </p>
              <p className="flex items-center gap-3 text-xs text-slate-600">
                <Mail className="size-4 text-slate-400" />
                {currentUser.email}
              </p>
              <p className="flex items-center gap-3 text-xs text-slate-600">
                <MapPin className="size-4 text-slate-400" />
                {currentUser.location}
              </p>
            </div>
            <div className="mt-6 space-y-2">
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void handleUpload(file);
                  event.target.value = "";
                }}
              />
              <Button variant="outline" loading={avatarBusy} onClick={() => fileRef.current?.click()}>
                <Upload className="size-4" />
                Upload profile picture
              </Button>
              {avatarObjectUrl ? (
                <Button variant="ghost" className="text-rose-700 hover:bg-rose-50" loading={avatarBusy} onClick={() => void handleRemoveAvatar()}>
                  Remove picture
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Representative details" />
            <CardContent className="grid gap-5 sm:grid-cols-2">
              <Field label="Full name">
                <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </Field>
              <Field label="Job title">
                <Input value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} />
              </Field>
              <Field label="Email address">
                <Input value={currentUser.email} disabled />
              </Field>
              <Field label="Mobile number">
                <Input value={phone} onChange={(event) => setPhone(event.target.value)} />
              </Field>
              <Field label="Preferred language">
                <Select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value === "am" ? "am" : "en")}
                >
                  <option value="en">English</option>
                  <option value="am">አማርኛ</option>
                </Select>
              </Field>
              <Field label="Primary location">
                <Input value={currentUser.location} disabled />
              </Field>
              <div className="sm:col-span-2 flex justify-end">
                <Button loading={saving} onClick={() => void handleSave()}>
                  <Save className="size-4" />
                  Save changes
                </Button>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader title="Institution identity & profile" />
            <CardContent className="space-y-5">
              {myInstitution ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                    <div className="flex items-center gap-3.5">
                      <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white text-[#093566]">
                        {myInstitution.logo_url ? (
                          <img src={myInstitution.logo_url} alt={institutionDisplayName} className="size-full object-cover" />
                        ) : (
                          <Building2 className="size-6" />
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-bold text-[#07182C]">{institutionDisplayName}</p>
                        <p className="text-xs text-slate-500">
                          {myInstitution.institution_type.replaceAll("_", " ")} · Short code: {myInstitution.code}
                        </p>
                      </div>
                    </div>
                    <StatusBadge status={myInstitution.status} />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="rounded-lg border border-slate-200 p-3.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Registration / TIN</p>
                      <p className="mt-1 font-mono text-xs font-semibold text-slate-800">
                        {myInstitution.registration_number ?? "—"} / {myInstitution.tin ?? "—"}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 p-3.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Licence Reference</p>
                      <p className="mt-1 font-mono text-xs font-semibold text-slate-800">
                        {myInstitution.licence_reference ?? "—"}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 p-3.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Onboarding Stage</p>
                      <p className="mt-1 text-xs font-semibold text-slate-800">
                        {myInstitution.onboarding_status ?? myInstitution.status}
                      </p>
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Trading / Short Name">
                      <Input
                        value={tradingName}
                        onChange={(e) => setTradingName(e.target.value)}
                        disabled={!canEditInstitution}
                      />
                    </Field>
                    <Field label="Institution Contact Email">
                      <Input
                        value={instEmail}
                        onChange={(e) => setInstEmail(e.target.value)}
                        disabled={!canEditInstitution}
                      />
                    </Field>
                    <Field label="Institution Contact Phone">
                      <Input
                        value={instPhone}
                        onChange={(e) => setInstPhone(e.target.value)}
                        disabled={!canEditInstitution}
                      />
                    </Field>
                    <Field label="Region">
                      <Input
                        value={instRegion}
                        onChange={(e) => setInstRegion(e.target.value)}
                        disabled={!canEditInstitution}
                      />
                    </Field>
                    <Field label="City">
                      <Input
                        value={instCity}
                        onChange={(e) => setInstCity(e.target.value)}
                        disabled={!canEditInstitution}
                      />
                    </Field>
                    <Field label="Official Address">
                      <Input
                        value={instAddress}
                        onChange={(e) => setInstAddress(e.target.value)}
                        disabled={!canEditInstitution}
                      />
                    </Field>
                    {canEditInstitution ? (
                      <Field label="Logo URL" className="sm:col-span-2">
                        <Input
                          value={instLogoUrl}
                          onChange={(e) => setInstLogoUrl(e.target.value)}
                          placeholder="https://..."
                        />
                      </Field>
                    ) : null}
                  </div>
                  {canEditInstitution ? (
                    <div className="flex justify-end">
                      <Button loading={instSaving} onClick={() => void handleSaveInstitution()}>
                        <Save className="size-4" />
                        Save institution profile
                      </Button>
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="grid gap-4 sm:grid-cols-3">
                  {[
                    ["Organization", currentUser.organization, Building2],
                    ["Verification", "Verified", BadgeCheck],
                    ["Authority", "Active representative", UserRound],
                  ].map(([label, value, Icon]) => {
                    const IconComponent = Icon as typeof Check;
                    return (
                      <div key={String(label)} className="rounded-lg border border-slate-200 p-4">
                        <IconComponent className="size-4 text-[#093566]" />
                        <p className="mt-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          {String(label)}
                        </p>
                        <p className="mt-1 text-xs font-semibold text-slate-800">{String(value)}</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
