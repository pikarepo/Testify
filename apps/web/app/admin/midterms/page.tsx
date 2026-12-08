import { AdminPage } from '@/components/admin/admin-page';
import { MidtermsPanel } from '@/components/admin/midterms-panel';
import { noIndex } from '@/lib/seo';

export const metadata = { title: 'Midterms', robots: noIndex };

export default function AdminMidtermsPage() {
  return (
    <AdminPage
      title="Midterms"
      description="Define exam periods and choose which subjects and chapters each period covers."
    >
      <MidtermsPanel />
    </AdminPage>
  );
}
