import type { Metadata } from 'next';
import { AppShell } from '@/components/app-shell';
import { ClassGate } from '@/components/workspace/class-gate';
import { noIndex } from '@/lib/seo';

export const metadata: Metadata = { robots: noIndex };

export default function AppLayout({ children }: { children: React.ReactNode }) {
  // Student routes are public. The gate only asks for class access, never for
  // an account, and the shell must never filter its children.
  return (
    <AppShell>
      <ClassGate />
      {children}
    </AppShell>
  );
}
