import { Suspense } from "react";
import { PracticeFlow } from "@/components/practice-flow";
import { Skeleton } from "@/components/ui/skeleton";
import { noIndex } from "@/lib/seo";

export const metadata = { title: "Practice", robots: noIndex };

export default function PracticePage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <PracticeFlow />
    </Suspense>
  );
}
