import Link from "next/link";

export function PublicHeader() {
  return (
    <header className="border-b border-white/10 bg-[#07182C]">
      <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between px-4 sm:px-6">
        <Link href="/verify" className="flex items-center gap-3">
          <div className="flex items-center rounded-lg bg-white px-2.5 py-1.5 shadow-xs">
            <img
              src="/ngelp-logo.png"
              alt="NGELP"
              className="h-6 w-auto object-contain"
            />
          </div>
          <p className="hidden text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-300 sm:block">
            Public Verification
          </p>
        </Link>
        <nav className="flex items-center gap-1">
          <Link
            href="/verify/help"
            className="hidden rounded-lg px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-white/8 hover:text-white sm:block"
          >
            Verification help
          </Link>
          <Link
            href="/login"
            className="ml-1 inline-flex items-center gap-2 rounded-lg border border-[#8FB7DD]/25 bg-[#8FB7DD]/10 px-3 py-2 text-xs font-semibold text-[#8FB7DD]"
          >
            Sign in
          </Link>
        </nav>
      </div>
    </header>
  );
}
