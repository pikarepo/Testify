import { AdminContentManager } from "@/components/admin/admin-content-manager";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { noIndex } from "@/lib/seo";
import { Suspense } from "react";

export const metadata = { title: "Manage content", robots: noIndex };

// The manager reads ?subject and ?chapter, which only exist at request time.
// Next 16 still reported it as blocked when prerendering (even though the page
// wraps the component in <Suspense>, and only when the build prerendered with a
// single worker), so opt this route into blocking rendering explicitly:
// https://nextjs.org/docs/messages/blocking-prerender-client-hook
export const instant = false;

function ContentManagerFallback() {
  return (
    <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground shadow-sm">
      Loading content manager…
    </div>
  );
}

export default function AdminContentPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1 bg-surface/60 py-6 sm:py-10">
        <div className="container-page">
          {/* The manager reads ?subject and ?chapter with useSearchParams. */}
          <Suspense fallback={<ContentManagerFallback />}>
            <AdminContentManager />
          </Suspense>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
