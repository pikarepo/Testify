import { AdminPage } from '@/components/admin/admin-page';
import { AdminSettings } from '@/components/admin/admin-settings';
import { noIndex } from '@/lib/seo';

export const metadata = { title: 'Settings', robots: noIndex };

export default function AdminSettingsPage() {
  return (
    <AdminPage
      title="Settings"
      description="Attempt policy, test timing, allowed email domains and rate limits for the whole class."
    >
      <AdminSettings />
    </AdminPage>
  );
}
