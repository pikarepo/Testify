import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";
import { publicPageMetadata } from "@/lib/seo";

export const metadata: Metadata = publicPageMetadata({
  title: "Terms and Conditions",
  description: "Rules for using the app, class access, and learning features.",
  path: "/terms",
});

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms and Conditions"
      updated="1 December 2026"
      intro="These terms explain the rules for using the app, accessing classes, and taking part in learning activities. They describe the current behavior of the service."
      sections={[
        {
          heading: "1. Using the app",
          paragraphs: [
            "You may browse learning content and student pages without creating an account. To access class-specific content, you must enter a valid class access code provided by an administrator or instructor.",
            "When you use the app as a guest, your learning activity stays on your device unless you choose to sign in. By using the service, you agree to follow these terms and use the app responsibly.",
          ],
        },
        {
          heading: "2. Accounts and class access",
          paragraphs: [
            "Signing in is optional. An account can help keep your learning progress connected to you, while guest access is designed for quick use on a single device.",
            "Class access codes are meant for authorized learners only. Do not share, publish, or misuse a class code. Administrators may issue, rotate, disable, or replace codes when needed.",
          ],
          bullets: [
            "Use your own account if you choose to sign in.",
            "Use only class codes you were given permission to use.",
            "Tell an administrator if you believe a code or account has been used improperly.",
          ],
        },
        {
          heading: "3. Practice, tests, and results",
          paragraphs: [
            "The app may offer practice activities, graded tests, assignments, study content, and progress views. Practice feedback is for learning, while graded results reflect submitted attempts according to the rules configured by your class or administrator.",
            "Some answers, especially written responses, may require manual review before a final result is available. Attempt limits, timing, availability, and scoring rules may vary by class or assessment.",
          ],
        },
        {
          heading: "4. Acceptable use",
          paragraphs: [
            "You agree not to misuse the service or interfere with other learners, instructors, or administrators.",
          ],
          bullets: [
            "Do not attempt to bypass access controls, class restrictions, or assessment rules.",
            "Do not scrape, copy, redistribute, or automate access to questions, answers, or study materials without permission.",
            "Do not upload harmful content, disrupt the service, or attempt unauthorized access to accounts or data.",
            "Do not use the app in a way that violates applicable laws, school policies, or instructor instructions.",
          ],
        },
        {
          heading: "5. Content and materials",
          paragraphs: [
            "Questions, study materials, assignments, and other learning content are provided for educational use within the app. Unless you have permission, you may not republish, sell, or distribute that content outside the service.",
            "If you submit written answers or other input, you are responsible for making sure it is appropriate and does not violate someone else’s rights.",
          ],
        },
        {
          heading: "6. Availability and changes",
          paragraphs: [
            "We aim to keep the app available and reliable, but the service may change, be interrupted, or be updated at any time. Features, content, access rules, and limits may be added, removed, or modified.",
            "These terms may also be updated when the service changes. The date at the top of this page shows when the terms were last updated.",
          ],
        },
        {
          heading: "7. Enforcement and contact",
          paragraphs: [
            "If these terms are violated, access may be limited, class access may be removed, attempts may be reviewed, or account access may be restricted by an administrator.",
            "For questions about access, content, or these terms, contact the administrator or instructor responsible for your class.",
          ],
        },
      ]}
    />
  );
}
