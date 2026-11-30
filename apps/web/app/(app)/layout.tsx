import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { noIndex } from "@/lib/seo";

export const metadata: Metadata = { robots: noIndex };

export default function AppLayout({ children }: { children: React.ReactNode }) {
  // Access is enforced per page; the shell must never filter its children.
  return <AppShell>{children}</AppShell>;
}
