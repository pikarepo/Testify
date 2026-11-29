import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";
import { publicPageMetadata } from "@/lib/seo";

export const metadata: Metadata = publicPageMetadata({
  title: "Terms and Conditions",
  description: "Rules for using go-quiz, how tests work and how access is managed.",
  path: "/terms",
});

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
          heading: "2. How the app works",
          paragraphs: [
            "The website shows you the pages and sends your actions to our server. The server checks your account, applies the class and role rules, grades tests, prepares links to files, and is the only part of the app that reads or writes the database.",
            "Your account details and test results are kept in our database. Uploaded pictures and PDFs are kept in private file storage, with links that expire after one hour. Google handles sign-in and account recovery; this app never receives your Google password. Your browser saves the session so you stay signed in. The privacy policy explains what is stored in each place.",
          ],
        },
        {
          heading: "3. Your account",
          bullets: [
            "Use your own Google account. Sharing credentials or signing in for someone else is not allowed.",
            "Your profile in our database stores your name, email, Google account identifier, role, semester and class. Administrators can update these fields.",
            "An administrator can block an account. A blocked account cannot use the app, including renewing an expired session.",
            "The first administrator accounts cannot be blocked or demoted through the admin interface.",
          ],
        },
        {
          heading: "4. Acceptable use",
          bullets: [
            "Do not try to bypass role checks, classroom restrictions, blocked accounts, email domain rules or request limits.",
            "Do not scrape bulk question data, share temporary file links, publish answer keys or automate attempts.",
            "Do not interfere with our servers, database, stored files or other users' sessions.",
          ],
          paragraphs: [
            "Our server applies three request limits to every action: one per account, one shared per network address, and one overall. Counters use your account identifier or your network address (IP address) and are kept only for a short time. Sign-in and graded-test submission have stricter limits. Exceeding a limit returns an error asking you to try again later.",
          ],
        },
        {
          heading: "5. Practice and graded tests",
          paragraphs: [
            "Practice mode returns questions with instant feedback and does not create a graded attempt. Graded tests are timed, store your answers in our database and produce a result that you and administrators can review.",
            "Graded tests allow 1 minute per question (for example, 100 questions = 100 minutes), with up to 3 attempts, a 50% pass mark and a 60-second grace period for slow connections. These values are set by the app's operator and only affect attempts started after a change.",
          ],
          bullets: [
            "An attempt cannot be started for another student or for a quiz that is not assigned to you.",
            "Once a class is selected on a student profile, it cannot be switched by the student from the app; an administrator controls enrollment.",
            "Administrators can void or extend attempts and can download attempt data as a spreadsheet file.",
          ],
        },
        {
          heading: "6. Course material",
          paragraphs: [
            "Subjects, chapters, topics, questions, exam periods, quizzes and chapter content are set up by administrators and kept in our database and private file storage. Links to files expire after one hour. Course content is made available for your study inside the app. Do not redistribute it outside the platform or share temporary links.",
          ],
        },
        {
          heading: "7. Availability and changes",
          paragraphs: [
            "The service is provided as configured by its operator across the website, our servers and database. No uptime guarantee or response-time commitment is published in the app. Features, course content, access rules and request limits can change; the current privacy policy and these terms will be updated when behavior changes.",
          ],
        },
        {
          heading: "8. Enforcement",
          paragraphs: [
            "Misuse can lead to restricted access or a block. There is no separate appeal contact published in the app; contact the administrator who manages your account.",
          ],
        },
      ]}
    />
  );
}
