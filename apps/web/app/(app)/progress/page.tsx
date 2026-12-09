import type { Metadata } from 'next';
import { ProgressPage } from '@/components/workspace/progress';

export const metadata: Metadata = { title: 'My progress' };

export default function Page() {
  return <ProgressPage />;
}
