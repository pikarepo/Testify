import { AdminPage } from '@/components/admin/admin-page';
import { AssignmentsPanel } from '@/components/admin/assignments-panel';
import { noIndex } from '@/lib/seo';

export const metadata = { title: 'Assignments', robots: noIndex };

export default function AdminAssignmentsPage() {
  return (
    <AdminPage
      title="Assignments"
      description="Assign a scoped quiz to a class, choose its question mix, and follow who has completed it."
    >
      <AssignmentsPanel />
    </AdminPage>
  );
}
