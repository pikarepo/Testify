import type { Metadata } from 'next';
import { SubjectsPage } from '@/components/workspace/subjects';

export const metadata: Metadata = { title: 'My subjects' };

export default function Page() {
  return <SubjectsPage />;
}
