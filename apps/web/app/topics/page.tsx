import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { TopicsBrowser } from "@/components/topics-browser";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { noIndex } from "@/lib/seo";
import { cn } from "@/lib/utils";

export const metadata = { title: "Topics", robots: noIndex };

export default function TopicsPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1">
        <section className="border-b border-border bg-surface py-10 sm:py-14">
          <div className="container-page space-y-4">
            <Badge variant="primary">Question bank</Badge>
            <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-5xl">
              Find your focus area.
            </h1>
            <p className="max-w-2xl text-base text-muted-foreground sm:text-lg">
              Every topic below is loaded from your question bank, with its
              question count and weight in a graded paper.
            </p>
          </div>
        </section>

        <section className="container-page py-8 sm:py-12">
          <TopicsBrowser />
        </section>

        <section className="container-page pb-14 sm:pb-20">
          <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-border bg-card p-5 sm:flex-row sm:items-center sm:p-6">
            <div>
              <h2 className="font-semibold">Not sure where to begin?</h2>
              <p className="text-sm text-muted-foreground">
                Start a mixed practice set and let the results point you in the
                right direction.
              </p>
            </div>
            <Link href="/practice" className={cn(buttonVariants(), "shrink-0")}>
              Mixed practice <ArrowRight />
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
