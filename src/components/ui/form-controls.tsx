"use client";

import {
  Children,
  Fragment,
  forwardRef,
  isValidElement,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export function Field({
  label,
  hint,
  error,
  required,
  children,
  className,
}: {
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1.5 block text-xs font-semibold text-slate-700">
        {label}
        {required ? <span className="ml-1 text-rose-600">*</span> : null}
      </span>
      {children}
      {error ? (
        <span className="mt-1.5 block text-xs text-rose-600">{error}</span>
      ) : hint ? (
        <span className="mt-1.5 block text-xs leading-5 text-slate-500">
          {hint}
        </span>
      ) : null}
    </label>
  );
}

export const Input = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement>
>(function Input({ className, ...props }, ref) {
  return (
    <input
      ref={ref}
      className={cn(
        "h-10 w-full rounded-lg border border-[#D0D5DD] bg-white px-3 text-sm text-[#101828] outline-none transition placeholder:text-[#98A2B3] focus:border-[#093566] focus:ring-2 focus:ring-[#093566]/15 disabled:bg-[#F9FAFB] disabled:text-[#667085]",
        className,
      )}
      {...props}
    />
  );
});

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

function textFromNode(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textFromNode).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return textFromNode(node.props.children);
  }
  return "";
}

function extractOptions(children: ReactNode): SelectOption[] {
  const result: SelectOption[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    if (child.type === Fragment) {
      const props = (child as ReactElement<{ children?: ReactNode }>).props;
      result.push(...extractOptions(props.children));
      return;
    }
    if (child.type === "optgroup") {
      const props = (child as ReactElement<{ children?: ReactNode }>).props;
      result.push(...extractOptions(props.children));
      return;
    }
    if (child.type === "option") {
      const props = (
        child as ReactElement<{
          value?: string | number;
          disabled?: boolean;
          children?: ReactNode;
          "data-description"?: string;
        }>
      ).props;
      const label = textFromNode(props.children).trim();
      const value =
        props.value !== undefined ? String(props.value) : label;
      result.push({
        value,
        label: label || value,
        description: props["data-description"],
        disabled: Boolean(props.disabled),
      });
    }
  });
  return result;
}

export interface SelectProps
  extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "children"> {
  children?: ReactNode;
  options?: SelectOption[];
  placeholder?: string;
  menuMinWidth?: number;
}

export const Select = forwardRef<HTMLButtonElement, SelectProps>(function Select(
  {
    className,
    children,
    options: explicitOptions,
    value,
    defaultValue,
    onChange,
    disabled,
    name,
    id,
    placeholder = "Select an option",
    menuMinWidth,
    "aria-label": ariaLabel,
    "aria-invalid": ariaInvalid,
  },
  ref,
) {
  const listboxId = useId();
  const options = useMemo(
    () => explicitOptions ?? extractOptions(children),
    [explicitOptions, children],
  );
  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState<string>(() =>
    defaultValue !== undefined ? String(defaultValue) : (options[0]?.value ?? ""),
  );
  const currentValue = isControlled ? String(value ?? "") : internalValue;
  const selectedOption =
    options.find((opt) => opt.value === currentValue) ??
    (!isControlled ? options[0] : undefined);

  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    openUpward: boolean;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const setRefs = (node: HTMLButtonElement | null) => {
    triggerRef.current = node;
    if (typeof ref === "function") ref(node);
    else if (ref) ref.current = node;
  };

  useEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const estimatedMenuHeight = Math.min(options.length * 44 + 16, 272);
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUpward =
        spaceBelow < estimatedMenuHeight && rect.top > spaceBelow;
      setCoords({
        top: openUpward ? rect.top - 6 : rect.bottom + 6,
        left: rect.left,
        width: Math.max(rect.width, menuMinWidth ?? 0),
        openUpward,
      });
    };

    updatePosition();
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);

    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onEscape);
    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onEscape);
    };
  }, [open, options.length, menuMinWidth]);

  const commitValue = (option: SelectOption) => {
    if (option.disabled) return;
    if (!isControlled) {
      setInternalValue(option.value);
    }
    if (onChange) {
      const syntheticEvent = {
        target: { value: option.value, name: name ?? "" },
        currentTarget: { value: option.value, name: name ?? "" },
      } as unknown as ChangeEvent<HTMLSelectElement>;
      onChange(syntheticEvent);
    }
    setOpen(false);
    triggerRef.current?.focus();
  };

  const toggleOpen = () => {
    if (disabled) return;
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        const idx = options.findIndex((o) => o.value === currentValue);
        setHighlightedIndex(idx >= 0 ? idx : 0);
      }
      return next;
    });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        const idx = options.findIndex((o) => o.value === currentValue);
        setHighlightedIndex(idx >= 0 ? idx : 0);
        setOpen(true);
        return;
      }
      const step = event.key === "ArrowDown" ? 1 : -1;
      setHighlightedIndex((prev) => {
        if (options.length === 0) return -1;
        let next = (prev + step + options.length) % options.length;
        let guard = 0;
        while (options[next]?.disabled && guard < options.length) {
          next = (next + step + options.length) % options.length;
          guard++;
        }
        return next;
      });
    } else if (event.key === "Enter" || event.key === " ") {
      if (open && highlightedIndex >= 0 && options[highlightedIndex]) {
        event.preventDefault();
        commitValue(options[highlightedIndex]);
      } else if (!open) {
        event.preventDefault();
        toggleOpen();
      }
    } else if (event.key === "Tab" && open) {
      setOpen(false);
    }
  };

  return (
    <>
      <button
        ref={setRefs}
        id={id}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid}
        disabled={disabled}
        onClick={(event) => {
          event.preventDefault();
          toggleOpen();
        }}
        onKeyDown={handleKeyDown}
        className={cn(
          "flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-[#D0D5DD] bg-white px-3 text-left text-sm text-[#101828] outline-none transition",
          "hover:border-[#93B4D8] hover:bg-[#F7FAFE]",
          open && "border-[#093566] bg-white ring-2 ring-[#093566]/15",
          "focus-visible:border-[#093566] focus-visible:ring-2 focus-visible:ring-[#093566]/15",
          "disabled:cursor-not-allowed disabled:bg-[#F9FAFB] disabled:text-[#667085] disabled:hover:border-[#D0D5DD]",
          className,
        )}
      >
        <span
          className={cn(
            "min-w-0 flex-1 truncate",
            !selectedOption && "text-[#98A2B3]",
          )}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-[#667085] transition-transform duration-150",
            open && "rotate-180 text-[#093566]",
          )}
        />
      </button>

      {open && coords && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={menuRef}
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel}
              style={{
                position: "fixed",
                top: coords.top,
                left: coords.left,
                width: coords.width,
                transform: coords.openUpward ? "translateY(-100%)" : undefined,
              }}
              className="z-[90] max-h-68 overflow-y-auto rounded-xl border border-[#D0D5DD] bg-white p-1.5 shadow-[0_14px_34px_-12px_rgba(9,53,102,0.24)]"
            >
              {options.length === 0 ? (
                <div className="px-3 py-2 text-xs text-[#667085]">
                  No options available
                </div>
              ) : (
                options.map((option, index) => {
                  const isSelected = option.value === currentValue;
                  const isHighlighted = index === highlightedIndex;
                  return (
                    <button
                      key={`${option.value}-${index}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={option.disabled}
                      onMouseEnter={() => setHighlightedIndex(index)}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        commitValue(option);
                      }}
                      className={cn(
                        "flex w-full items-start justify-between gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors",
                        option.disabled
                          ? "cursor-not-allowed opacity-45"
                          : isSelected
                            ? "bg-[#E3EFFB] font-semibold text-[#093566]"
                            : isHighlighted
                              ? "bg-[#EBF3FB] text-[#093566]"
                              : "text-[#1E293B] hover:bg-[#EBF3FB] hover:text-[#093566]",
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{option.label}</span>
                        {option.description ? (
                          <span className="mt-0.5 block text-[11.5px] font-normal leading-4 text-[#64748B]">
                            {option.description}
                          </span>
                        ) : null}
                      </span>
                      {isSelected ? (
                        <Check className="mt-0.5 size-4 shrink-0 text-[#093566]" />
                      ) : null}
                    </button>
                  );
                })
              )}
            </div>,
            document.body,
          )
        : null}
    </>
  );
});

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className, ...props }, ref) {
  return (
    <textarea
      ref={ref}
      className={cn(
        "min-h-24 w-full resize-y rounded-lg border border-[#D0D5DD] bg-white px-3 py-2.5 text-sm text-[#101828] outline-none transition placeholder:text-[#98A2B3] focus:border-[#093566] focus:ring-2 focus:ring-[#093566]/15",
        className,
      )}
      {...props}
    />
  );
});

export function Checkbox({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 size-4 rounded border-[#D0D5DD] accent-[#093566]"
      />
      <span>
        <span className="block text-sm font-medium text-slate-800">{label}</span>
        {description ? (
          <span className="mt-0.5 block text-xs leading-5 text-slate-500">
            {description}
          </span>
        ) : null}
      </span>
    </label>
  );
}
