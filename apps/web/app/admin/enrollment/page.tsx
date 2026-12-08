import { AdminEnrollmentCodes } from '@/components/admin/admin-enrollment-codes';
import { AdminPage } from '@/components/admin/admin-page';
import { noIndex } from '@/lib/seo';

export const metadata = { title: 'Enrollment codes', robots: noIndex };

export default function AdminEnrollmentPage() {
  return (
    <AdminPage
      title="Enrollment codes"
      description="Create shareable class codes, cap their usage, set an expiry, and revoke them at any time."
    >
      <AdminEnrollmentCodes />
    </AdminPage>
  );
}
