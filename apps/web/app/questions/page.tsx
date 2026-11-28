import { QuestionBankView } from "@/components/question-bank-view";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

export const metadata = { title: "Question bank" };

export default function QuestionsPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1 bg-surface/60 py-10">
        <div className="container-page">
          <QuestionBankView />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
