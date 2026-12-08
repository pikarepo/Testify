import { AdminPage } from '@/components/admin/admin-page';
import { AdminAttempts } from '@/components/admin/admin-attempts';
import { noIndex } from '@/lib/seo';

export const metadata = { title: 'Attempts & grading', robots: noIndex };

export default function AdminAttemptsPage() {
  return (
    <AdminPage
      title="Attempts & grading"
      description="Inspect submissions, grade written answers, extend time for a student, or void an invalid attempt."
    >
      <AdminAttempts />
    </AdminPage>
  );
}
