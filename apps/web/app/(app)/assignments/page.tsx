import type { Metadata } from 'next';
import { AssignmentsPage } from '@/components/workspace/assignments';

export const metadata: Metadata = { title: 'Assignments' };

export default function Page() {
  return <AssignmentsPage />;
}
