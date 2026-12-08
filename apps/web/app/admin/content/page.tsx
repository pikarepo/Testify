import { Suspense } from 'react';
import { AdminContentManager } from '@/components/admin/admin-content-manager';
import { AdminPage } from '@/components/admin/admin-page';
import { Skeleton } from '@/components/ui/skeleton';
import { noIndex } from '@/lib/seo';

export const metadata = { title: 'Study content', robots: noIndex };

function ContentManagerFallback() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-24 w-full rounded-xl" />
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  );
}

// ?subject and ?chapter are read here, on the server, inside the Suspense
// boundary so the client manager never calls useSearchParams() during
// prerendering.
type ContentSearchParams = Promise<Record<string, string | string[] | undefined>>;

async function ContentManagerForParams({ searchParams }: { searchParams: ContentSearchParams }) {
  const params = await searchParams;
  const subject = typeof params.subject === 'string' ? params.subject : '';
  const chapter = typeof params.chapter === 'string' ? params.chapter : '';
  return <AdminContentManager initialSubjectId={subject} initialChapterId={chapter} />;
}

export default function AdminContentPage({ searchParams }: { searchParams: ContentSearchParams }) {
  return (
    <AdminPage
      title="Study content"
      description="Upload PDFs, images and ZIP archives, or attach links and notes to a chapter. Students see only their class scope."
    >
      <Suspense fallback={<ContentManagerFallback />}>
        <ContentManagerForParams searchParams={searchParams} />
      </Suspense>
    </AdminPage>
  );
}
