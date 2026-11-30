import type { Metadata } from "next";
import { TestPage } from "@/components/workspace/test";
import { noIndex } from "@/lib/seo";

export const metadata: Metadata = { title: "Graded test", robots: noIndex };

export default function Page() {
  return <TestPage />;
}
