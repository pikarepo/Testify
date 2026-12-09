import type { Metadata } from 'next';
import { ContentPage } from '@/components/workspace/content';
import { noIndex } from '@/lib/seo';

export const metadata: Metadata = { title: 'Study content', robots: noIndex };

export default function Page() {
  return <ContentPage />;
}
