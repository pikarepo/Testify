import { TestFlow } from "@/components/test-flow";
import { noIndex } from "@/lib/seo";

export const metadata = { title: "Graded test", robots: noIndex };

export default function TestPage() {
  return <TestFlow />;
}
