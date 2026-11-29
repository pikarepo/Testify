import { TestFlow } from "@/components/test-flow";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { noIndex } from "@/lib/seo";

export const metadata = { title: "Graded test", robots: noIndex };

export default function TestPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1 bg-surface/60 py-6 sm:py-10">
        <div className="container-page">
          <TestFlow />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
