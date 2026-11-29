import { ResultsView } from "@/components/results-view";
import { noIndex } from "@/lib/seo";

export const metadata = { title: "Results", robots: noIndex };

export default function ResultsPage() {
  return <ResultsView />;
}
