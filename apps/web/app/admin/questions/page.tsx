import { AdminPage } from '@/components/admin/admin-page';
import { QuestionPanel } from '@/components/admin/question-panel';
import { noIndex } from '@/lib/seo';

export const metadata = { title: 'Question bank', robots: noIndex };

export default function AdminQuestionsPage() {
  return (
    <AdminPage
      title="Question bank"
      description="Write and edit questions, set the correct answer, and attach images or supporting PDFs."
    >
      <QuestionPanel />
    </AdminPage>
  );
}
