import { AdminPage } from '@/components/admin/admin-page';
import { SubjectPanel } from '@/components/admin/subject-panel';
import { noIndex } from '@/lib/seo';

export const metadata = { title: 'Subjects & chapters', robots: noIndex };

export default function AdminCatalogPage() {
  return (
    <AdminPage
      title="Subjects & chapters"
      description="Organise the subject, chapter and topic tree that drives practice, tests and progress reports."
    >
      <SubjectPanel />
    </AdminPage>
  );
}
