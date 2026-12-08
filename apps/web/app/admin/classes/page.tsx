import { AdminPage } from '@/components/admin/admin-page';
import { EnrollmentPanel } from '@/components/admin/enrollment-panel';
import { SetupPanel } from '@/components/admin/setup-panel';
import { noIndex } from '@/lib/seo';

export const metadata = { title: 'Classes', robots: noIndex };

export default function AdminClassesPage() {
  return (
    <AdminPage
      title="Classes"
      description="Create semesters and sections, assign subjects to a class, and move students between sections."
    >
      <div className="space-y-6">
        <SetupPanel />
        <EnrollmentPanel />
      </div>
    </AdminPage>
  );
}
