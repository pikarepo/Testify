import type { Metadata } from "next";
import { PracticePage } from "@/components/workspace/practice";
import { noIndex } from "@/lib/seo";

export const metadata: Metadata = { title: "Practice", robots: noIndex };

export default function Page() {
  return <PracticePage />;
}
