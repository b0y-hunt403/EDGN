import type { ButtonHTMLAttributes } from "react";
import { LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "danger";

export function buttonStyles(
  variant: ButtonVariant = "primary",
  size: "sm" | "md" | "lg" = "md",
): string {
  const variants: Record<ButtonVariant, string> = {
    primary:
      "border-transparent bg-[#093566] text-white shadow-2xs hover:bg-[#062447]",
    secondary:
      "border-transparent bg-[#101828] text-white shadow-2xs hover:bg-[#1D2939]",
    outline:
      "border-[#EAECF0] bg-white text-[#344054] hover:border-[#D0D5DD] hover:bg-[#F9FAFB]",
    ghost:
      "border-transparent bg-transparent text-[#475467] hover:bg-[#F2F4F7] hover:text-[#101828]",
    danger:
      "border-transparent bg-[#D92D20] text-white shadow-2xs hover:bg-[#B42318]",
  };
  const sizes = {
    sm: "h-8 px-3 text-xs",
    md: "h-9.5 px-3.5 text-[13px]",
    lg: "h-10 px-4 text-[13.5px]",
  };
  return cn(
    "inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#093566]/25 disabled:cursor-not-allowed disabled:opacity-55",
    variants[variant],
    sizes[size],
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: "sm" | "md" | "lg";
  loading?: boolean;
}

export function Button({
  variant = "primary",
  size = "md",
  loading,
  className,
  children,
  disabled,
  ...props
}: ButtonProps) {
  return (
    <button
      className={cn(buttonStyles(variant, size), className)}
      disabled={disabled || loading}
      {...props}
    >
      {loading && <LoaderCircle className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}
