import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "Terms and Conditions",
  description: "Rules for using go-quiz, how tests work and how access is managed.",
};

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms and Conditions"
      updated="29 November 2026"
      intro="These terms explain the rules for using go-quiz. They are written to match the features and controls that the app has today."
      sections={[
        {
          heading: "1. Using the app",
          paragraphs: [
            "You may view the public pages without an account. To use practice, graded tests, the question bank, topics and results you must sign in with Google. Students must also select or be assigned a class before those features unlock. Administrators can work without a class enrollment.",
            "By signing in and using the learning features, you agree to these terms.",
          ],
        },
        {
          heading: "2. Your account",
          bullets: [
            "Use your own Google account. Sharing credentials or signing in for someone else is not allowed.",
            "Your profile stores your name, email, role, semester and class. Administrators can update these fields.",
            "An administrator can block an account. A blocked account cannot call the API, including the refresh endpoint that issues new tokens.",
            "Bootstrap administrator accounts cannot be blocked or demoted through the admin interface.",
          ],
        },
        {
          heading: "3. Acceptable use",
          bullets: [
            "Do not try to bypass role checks, classroom restrictions, block lists, email domain rules or rate limits.",
            "Do not scrape bulk question data, share signed file links, publish answer keys or automate attempts.",
            "Do not interfere with the API, the database or other users' sessions.",
          ],
          paragraphs: [
            "The API enforces three request budgets for every request: a per-user or per-route limit, a per-IP limit shared across routes, and an overall app-wide limit. Sign-in and graded-test submission have stricter route limits. Exceeding a limit returns HTTP 429.",
          ],
        },
        {
          heading: "4. Practice and graded tests",
          paragraphs: [
            "Practice mode returns questions with instant feedback and does not create a graded attempt. Graded tests are timed, store your answers and produce a result that you and administrators can review.",
            "The API's default graded policy is a 45-minute duration, up to 3 attempts, a 50% pass mark and a 60-second late grace period. These values come from the server environment, can be changed by the operator, and only affect attempts started after a change.",
          ],
          bullets: [
            "An attempt cannot be started for another student or for an assignment that is not assigned to you.",
            "Once a classroom is selected on a student profile, it cannot be switched by the student from the app; an administrator controls enrollment.",
            "Administrators can void or extend attempts and can export attempt data as CSV.",
          ],
        },
        {
          heading: "5. Course material",
          paragraphs: [
            "Subjects, chapters, topics, questions, images, PDFs, assignments and midterms are provided by administrators. Course content is made available for your study inside the app. Do not redistribute it outside the platform or share temporary signed links.",
          ],
        },
        {
          heading: "6. Availability and changes",
          paragraphs: [
            "The service is provided as configured by its operator. No uptime guarantee or response-time commitment is published in the app. Features, catalog content, security settings and rate limits can change; the current privacy policy and these terms will be updated when behavior changes.",
          ],
        },
        {
          heading: "7. Enforcement",
          paragraphs: [
            "Misuse can lead to restricted access or a block. There is no separate appeal contact published in the app; contact the administrator who manages your account.",
          ],
        },
      ]}
    />
  );
}
