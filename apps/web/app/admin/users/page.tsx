import { AdminPage } from '@/components/admin/admin-page';
import { UsersPanel } from '@/components/admin/users-panel';
import { noIndex } from '@/lib/seo';

export const metadata = { title: 'Users & roles', robots: noIndex };

export default function AdminUsersPage() {
  return (
    <AdminPage
      title="Users & roles"
      description="Promote instructors, demote accounts, and block users without deleting their history."
    >
      <UsersPanel />
    </AdminPage>
  );
}
