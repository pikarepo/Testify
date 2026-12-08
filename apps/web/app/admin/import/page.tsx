import { AdminPage } from '@/components/admin/admin-page';
import { ImportPanel } from '@/components/admin/import-panel';
import { noIndex } from '@/lib/seo';

export const metadata = { title: 'Bulk import', robots: noIndex };

export default function AdminImportPage() {
  return (
    <AdminPage
      title="Bulk import"
      description="Validate and import a full catalog payload in one step. Nothing is written until the payload passes validation."
    >
      <ImportPanel />
    </AdminPage>
  );
}
