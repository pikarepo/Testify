import type { Metadata } from 'next';
import { ResultsPage } from '@/components/workspace/results';
import { noIndex } from '@/lib/seo';

export const metadata: Metadata = { title: 'Results', robots: noIndex };

export default function Page() {
  return <ResultsPage />;
}
