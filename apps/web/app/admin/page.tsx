import { AdminView } from "@/components/admin/admin-view";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { noIndex } from "@/lib/seo";

export const metadata = { title: "Admin", robots: noIndex };

export default function AdminPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1 bg-surface/60 py-6 sm:py-10">
        <div className="container-page">
          <AdminView />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
