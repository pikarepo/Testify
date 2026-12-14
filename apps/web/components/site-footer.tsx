import Link from 'next/link';
import { Brand } from '@/components/brand';

/** Near-black footer band, matching the reference marketplace's footer. */
export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-footer text-footer-foreground">
      <div className="container-page flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 text-xs text-footer-muted">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Brand compact tone="on-dark" />
          <nav className="flex items-center gap-1" aria-label="Legal">
            <Link
              href="/privacy"
              className="inline-flex min-h-11 items-center rounded-sm px-2 transition-colors hover:text-footer-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-footer lg:min-h-8"
            >
              Privacy
            </Link>
            <Link
              href="/terms"
              className="inline-flex min-h-11 items-center rounded-sm px-2 transition-colors hover:text-footer-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-footer lg:min-h-8"
            >
              Terms
            </Link>
            <Link
              href="/android"
              className="inline-flex min-h-11 items-center rounded-sm px-2 transition-colors hover:text-footer-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-footer lg:min-h-8"
            >
              Android app
            </Link>
          </nav>
        </div>
        <span className="rounded-sm border border-footer-muted/40 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.02em]">
          Revised
        </span>
      </div>
    </footer>
  );
}
