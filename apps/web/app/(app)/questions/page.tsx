import { QuestionBankView } from "@/components/question-bank-view";
import { noIndex } from "@/lib/seo";

export const metadata = { title: "Question bank", robots: noIndex };

export default function QuestionsPage() {
  return <QuestionBankView />;
}
