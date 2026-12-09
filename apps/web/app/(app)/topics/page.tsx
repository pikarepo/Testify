import type { Metadata } from 'next';
import { TopicsPage } from '@/components/workspace/topics';
import { noIndex } from '@/lib/seo';

export const metadata: Metadata = { title: 'Topics', robots: noIndex };

export default function Page() {
  return <TopicsPage />;
}
