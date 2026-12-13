import type { Metadata } from 'next';
import { AiDraftsPage } from '@/components/workspace/ai-drafts';
import { noIndex } from '@/lib/seo';

export const metadata: Metadata = { title: 'AI drafts', robots: noIndex };

export default function Page() {
  return <AiDraftsPage />;
}
