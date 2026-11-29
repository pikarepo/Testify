import { TopicsView } from "@/components/student/topics-view";
import { noIndex } from "@/lib/seo";

export const metadata = { title: "Topics", robots: noIndex };

export default function TopicsPage() {
  return <TopicsView />;
}
