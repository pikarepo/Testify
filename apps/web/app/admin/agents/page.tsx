import { AdminAgents } from '@/components/admin/admin-agents';
import { AdminPage } from '@/components/admin/admin-page';
import { noIndex } from '@/lib/seo';

export const metadata = { title: 'AI generation', robots: noIndex };

export default function AdminAgentsPage() {
  return (
    <AdminPage
      title="AI generation"
      description="Queue question or study-content jobs for the agent service, review student drafts, and manage per-user API tokens."
    >
      <AdminAgents />
    </AdminPage>
  );
}
