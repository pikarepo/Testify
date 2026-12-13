import type { Metadata } from 'next';
import { QuizzesPage } from '@/components/workspace/quizzes';

export const metadata: Metadata = { title: 'Quizzes' };

export default function Page() {
  return <QuizzesPage />;
}
