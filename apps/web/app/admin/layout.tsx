import type { Metadata } from 'next';
import { AdminShell } from '@/components/admin/admin-shell';
import { noIndex } from '@/lib/seo';

export const metadata: Metadata = { robots: noIndex };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
