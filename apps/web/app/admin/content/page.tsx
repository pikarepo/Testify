import { AdminContentManager } from "@/components/admin/admin-content-manager";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { noIndex } from "@/lib/seo";
import { Suspense } from "react";

export const metadata = { title: "Manage content", robots: noIndex };

function ContentManagerFallback() {
  return (
    <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground shadow-sm">
      Loading content manager…
    </div>
  );
}

// ?subject and ?chapter are read here, on the server, inside the Suspense
// boundary. The client component used to call useSearchParams() itself, which
// Next 16 reported as "outside of <Suspense>" while prerendering with a single
// worker even though this boundary existed, so the URL data is resolved before
// the manager renders instead.
type ContentSearchParams = Promise<Record<string, string | string[] | undefined>>;

async function ContentManagerForParams({ searchParams }: { searchParams: ContentSearchParams }) {
  const params = await searchParams;
  const subject = typeof params.subject === "string" ? params.subject : "";
  const chapter = typeof params.chapter === "string" ? params.chapter : "";
  return <AdminContentManager initialSubjectId={subject} initialChapterId={chapter} />;
}

export default function AdminContentPage({ searchParams }: { searchParams: ContentSearchParams }) {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1 bg-surface/60 py-6 sm:py-10">
        <div className="container-page">
          <Suspense fallback={<ContentManagerFallback />}>
            <ContentManagerForParams searchParams={searchParams} />
          </Suspense>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
