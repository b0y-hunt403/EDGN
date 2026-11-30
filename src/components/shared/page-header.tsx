import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  breadcrumbs,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  breadcrumbs?: string[];
}) {
  return (
    <div className="mb-5">
      {breadcrumbs && breadcrumbs.length > 0 ? (
        <div className="mb-2 flex flex-wrap items-center gap-1.5 text-xs font-medium text-[#667085]">
          {breadcrumbs.map((item, index) => (
            <span key={item} className="flex items-center gap-1.5">
              {index > 0 ? <ChevronRight className="size-3" /> : null}
              <span className={index === breadcrumbs.length - 1 ? "text-[#344054]" : ""}>
                {item}
              </span>
            </span>
          ))}
        </div>
      ) : null}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          {eyebrow ? (
            <p className="mb-1 text-[11.5px] font-medium text-[#667085]">
              {eyebrow}
            </p>
          ) : null}
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#101828] sm:text-[24px]">
            {title}
          </h1>
          {description ? (
            <p className="mt-1 max-w-3xl text-[13px] leading-5 text-[#667085]">
              {description}
            </p>
          ) : null}
        </div>
        {actions ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </div>
    </div>
  );
}
