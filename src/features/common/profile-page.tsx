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
  const { currentUser, language, setLanguage, addToast } = useDemo();
  const { user, updateProfile } = useAuth();
  const [fullName, setFullName] = useState(user?.name ?? currentUser.name);
  const [jobTitle, setJobTitle] = useState(user?.title || currentUser.title);
  const [phone, setPhone] = useState(user?.phone ?? "+251911000006");
  const [saving, setSaving] = useState(false);
  const [avatarObjectUrl, setAvatarObjectUrl] = useState<string | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    async function loadAvatar() {
      const avatar = await authService.getAvatar(user?.id ?? currentUser.id);
      if (!active || !avatar) return;
      objectUrl = URL.createObjectURL(avatar.blob);
      setAvatarObjectUrl(objectUrl);
    }
    void loadAvatar();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [user?.id, currentUser.id]);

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
      const refreshed = await authService.refreshUser();
      const avatar = await authService.getAvatar(refreshed.id);
      setAvatarObjectUrl(avatar ? URL.createObjectURL(avatar.blob) : null);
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
      const refreshed = await authService.refreshUser();
      const avatar = await authService.getAvatar(refreshed.id);
      setAvatarObjectUrl(avatar ? URL.createObjectURL(avatar.blob) : null);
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
      addToast("Profile updated", "Your representative details were saved.");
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

  return (
    <>
      <PageHeader title="Profile & organization" />
      <div className="grid gap-6 xl:grid-cols-[320px_minmax(0,1fr)]">
        <Card className="h-fit">
          <CardContent className="p-6 text-center">
            <div className="mx-auto flex size-20 items-center justify-center overflow-hidden rounded-xl bg-[#093566] text-xl font-bold text-white">
              {avatarObjectUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={avatarObjectUrl} alt={`${fullName} profile`} className="size-full object-cover" />
              ) : (
                currentUser.initials
              )}
            </div>
            <h2 className="mt-4 text-lg font-semibold text-slate-950">{fullName}</h2>
            <p className="mt-1 text-sm text-slate-500">{jobTitle}</p>
            <StatusBadge status="VERIFIED" label="Verified representative" className="mt-4" />
            <div className="mt-6 space-y-3 border-t border-slate-100 pt-5 text-left">
              <p className="flex items-center gap-3 text-xs text-slate-600">
                <Building2 className="size-4 text-slate-400" />
                {currentUser.organization}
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
            <CardHeader title="Organization verification" />
            <CardContent>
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
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
