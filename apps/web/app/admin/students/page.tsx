import { AdminPage } from '@/components/admin/admin-page';
import { AdminStudents } from '@/components/admin/admin-students';
import { noIndex } from '@/lib/seo';

export const metadata = { title: 'Students', robots: noIndex };

export default function AdminStudentsPage() {
  return (
    <AdminPage
      title="Students"
      description="Search enrolled students, open a full report and review individual progress and attempts."
    >
      <AdminStudents />
    </AdminPage>
  );
}
