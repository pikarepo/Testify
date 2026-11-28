import { Suspense } from "react";
import { PracticeFlow } from "@/components/practice-flow";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata = { title: "Practice" };

export default function PracticePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1 bg-surface/60 py-10">
        <div className="container-page">
          <Suspense fallback={<Skeleton className="h-96 w-full max-w-4xl" />}>
            <PracticeFlow />
          </Suspense>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
