import { AdminPage } from '@/components/admin/admin-page';
import { AssignmentsPanel } from '@/components/admin/assignments-panel';
import { noIndex } from '@/lib/seo';

export const metadata = { title: 'Assignments', robots: noIndex };

export default function AdminAssignmentsPage() {
  return (
    <AdminPage
      title="Assignments"
      description="Post a file assignment for a class, upload a safe teacher file, set the due time, and receive safe file submissions."
    >
      <AssignmentsPanel kind="file_assignment" />
    </AdminPage>
  );
}
