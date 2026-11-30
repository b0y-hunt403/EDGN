export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex min-w-0 items-center">
      {compact ? (
        <img
          src="/ngelp-logo-mark.png"
          alt="NGELP"
          className="h-7 w-auto max-w-[44px] object-contain"
        />
      ) : (
        <img
          src="/ngelp-logo.png"
          alt="NGELP"
          className="h-8 w-auto max-w-[140px] object-contain"
        />
      )}
    </div>
  );
}
