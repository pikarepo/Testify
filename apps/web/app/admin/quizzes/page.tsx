import { AdminPage } from '@/components/admin/admin-page';
import { AssignmentsPanel } from '@/components/admin/assignments-panel';
import { noIndex } from '@/lib/seo';

export const metadata = { title: 'Quizzes', robots: noIndex };

export default function AdminQuizzesPage() {
  return (
    <AdminPage
      title="Quizzes"
      description="Create a timed quiz for a class, set the number of attempts each student gets, and review paper submissions."
    >
      <AssignmentsPanel kind="quiz" />
    </AdminPage>
  );
}
