import Link from "next/link";
import { Brand } from "@/components/brand";

export function SiteFooter() {
  return (
    <footer className="border-t px-15 border-border bg-surface">
      <div className="container-page flex min-h-14 flex-wrap items-center justify-between gap-3 py-3 text-xs text-muted-foreground">
        <div className="flex items-center gap-4">
          <Brand compact />
          <nav className="flex items-center gap-3" aria-label="Legal">
            <Link href="/privacy" className="hover:text-foreground">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-foreground">
              Terms
            </Link>
          </nav>
        </div>
        <span className="rounded-full border border-border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide">
          Revised
        </span>
      </div>
    </footer>
  );
}
