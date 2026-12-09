import type { Metadata } from 'next';
import { QuestionsPage } from '@/components/workspace/questions';
import { noIndex } from '@/lib/seo';

export const metadata: Metadata = { title: 'Question bank', robots: noIndex };

export default function Page() {
  return <QuestionsPage />;
}
