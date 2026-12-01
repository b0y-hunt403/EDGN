"use client";

import { Select, type SelectOption } from "@/components/ui/form-controls";
import { COUNTRY_DIAL_CODES, flagEmoji } from "@/config/countries";
import { cn } from "@/lib/utils";

const DIAL_OPTIONS: SelectOption[] = COUNTRY_DIAL_CODES.map((country) => ({
  value: country.iso,
  label: `${flagEmoji(country.iso)} ${country.dial}`,
  description: country.name,
}));

export interface PhoneInputProps {
  id?: string;
  name?: string;
  /** ISO 3166-1 alpha-2 country code selected in the dial-code menu (e.g. "ET"). */
  country: string;
  onCountryChange: (iso: string) => void;
  /** National phone number digits, without the country dial code. */
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  hasError?: boolean;
  /** "light" = default forms, "strong" = rounded login form border. */
  tone?: "light" | "strong";
  rounded?: "lg" | "full";
  describedBy?: string;
}

/**
 * Phone number field with a standard dial-code picker (flag + E.164 code) and a
 * numeric-friendly tel input. The dial-code trigger is wrapped in a fixed-width
 * container so the input always keeps its share of the row.
 */
export function PhoneInput({
  id,
  name,
  country,
  onCountryChange,
  value,
  onValueChange,
  placeholder = "911 000 006",
  autoComplete = "tel",
  hasError = false,
  tone = "light",
  rounded = "lg",
  describedBy,
}: PhoneInputProps) {
  return (
    <div
      className={cn(
        "flex h-11 w-full overflow-hidden border bg-white transition",
        rounded === "full" ? "rounded-full" : "rounded-lg",
        hasError
          ? "border-[#DC2626] focus-within:border-[#DC2626] focus-within:ring-3 focus-within:ring-[#DC2626]/10"
          : tone === "strong"
            ? "border-[#94A3B8]/80 focus-within:border-[#093566] focus-within:ring-3 focus-within:ring-[#093566]/10"
            : "border-[#CBD5E1] hover:border-[#94A3B8] focus-within:border-[#093566] focus-within:ring-3 focus-within:ring-[#093566]/10",
      )}
    >
      <div className="relative w-[122px] shrink-0 border-r border-[#E2E8F0] bg-[#F8FAFC]">
        <Select
          aria-label="Country dial code"
          value={country}
          onChange={(event) => onCountryChange(event.target.value)}
          options={DIAL_OPTIONS}
          menuMinWidth={190}
          className="h-full w-full rounded-none border-0 bg-transparent pl-3.5 pr-2.5 text-xs font-semibold focus-visible:ring-0"
        />
      </div>
      <input
        id={id}
        name={name}
        type="tel"
        inputMode="tel"
        autoComplete={autoComplete}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        placeholder={placeholder}
        aria-invalid={hasError || undefined}
        aria-describedby={describedBy}
        className="h-full min-w-0 flex-1 bg-transparent px-3.5 text-sm text-[#1E293B] outline-none placeholder:text-[#94A3B8]"
      />
    </div>
  );
}
