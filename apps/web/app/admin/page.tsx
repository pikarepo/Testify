import { AdminOverview } from '@/components/admin/admin-overview';
import { AdminPage } from '@/components/admin/admin-page';
import { noIndex } from '@/lib/seo';

export const metadata = { title: 'Dashboard', robots: noIndex };

export default function AdminDashboardPage() {
  return (
    <AdminPage
      title="Instructor dashboard"
      description="A live snapshot of your class: accuracy, score distribution, the hardest concepts and the grading backlog."
    >
      <AdminOverview />
    </AdminPage>
  );
}
