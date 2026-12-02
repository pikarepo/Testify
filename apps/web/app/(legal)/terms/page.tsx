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
      updated="1 December 2026"
      intro="These terms explain the rules for using go-quiz. They reflect the current database schema, API flows, and authentication controls active in the app today."
      sections={[
        {
          heading: "1. Using the app",
          paragraphClass: "legal-paragraph",
          headingClass: "legal-heading",
          bulletClass: "legal-bullet",
          paragraphs: [
            "You may use student pages and learning content without an account. Guests verify a class enrollment code issued by an administrator; guest answers, attempts, progress, and reports stay in the browser and are not stored on our server. Signing in with Google is optional and enables account features such as server-side saved progress.",
            "Students must have a verified class before class-specific learning endpoints unlock; administrators can manage content without a class enrollment. By using the learning features, you agree to these terms.",
          ],
        },
        {
          heading: "2. How the app works",
          paragraphs: [
            "The web app sends your actions to our API server, which verifies your bearer token, enforces role, blocklist, email-domain, and class-enrollment middleware, serves signed file links, and is the only component that reads or writes the database.",
            "Account records, course catalogs, assignments, and signed-in students' test attempts are stored in our database. Guest attempts and reports are kept only in browser storage. Uploaded study files (PDFs, ZIP archives, and images) are kept in private storage and accessed via temporary signed download links. Google and the authentication provider handle sign-in and token rotation; this app never receives your Google password.",
          ],
        },
        {
          heading: "3. Your account and authentication",
          bullets: [
            "Use your own Google account. Sharing credentials or signing in on behalf of someone else is not allowed.",
            "Your browser stores your access token, refresh token, expiration time, and profile snapshot so you remain signed in; expired tokens are rotated through our server's refresh endpoint.",
            "Administrators can update your display name, role, semester, and class, block or unblock your account, or delete your account.",
            "A blocked account is rejected on all authenticated requests and cannot mint a new session through the refresh endpoint. Protected primary administrator accounts cannot be blocked, demoted, or deleted through the admin interface.",
          ],
        },
        {
          heading: "4. Acceptable use and request limits",
          bullets: [
            "Do not attempt to bypass role checks, class-enrollment gates, blocked-account checks, email-domain allowlists, or rate limits.",
            "Do not scrape bulk question data, redistribute temporary signed download links, publish answer keys, or automate test attempts.",
            "Do not interfere with our API server, database, rate-limit store, private file storage, or other users' sessions.",
          ],
          paragraphs: [
            "Our server enforces request size guards (1 MB JSON limit, 10 MB standard upload limit, 60 MB ZIP upload limit) and sliding-window rate limits per account, per IP address, and globally, with stricter limits on sign-in and test submission. Exceeding a limit returns a temporary error asking you to try again later.",
          ],
        },
        {
          heading: "5. Practice, graded tests, and written answers",
          paragraphs: [
            "Practice mode provides immediate feedback and does not create a graded attempt. Graded tests support multiple-choice (MCQ), short-answer, and long-answer questions, auto-save in-progress answers to our database so you can resume an active attempt, and record your final or abandoned attempt.",
            "Graded tests allow 1 minute per question (for example, 100 questions = 100 minutes), with up to 3 attempts, a 50% pass mark, and a 60-second grace period for slow connections (as configured by the operator; changes apply only to attempts started afterwards).",
          ],
          bullets: [
            "An attempt cannot be started for another student or for a quiz or subject outside your enrolled class.",
            "Once a student selects a class on their profile, switching classes is restricted and managed by an administrator.",
            "Short-answer and long-answer responses may remain in pending review until graded by an administrator, who can also add feedback, void or extend attempts, and export attempt data as a spreadsheet.",
          ],
        },
        {
          heading: "6. Course material and study content",
          paragraphs: [
            "Subjects, chapters, topics, questions, midterm periods, quiz assignments, and chapter study content (PDFs, ZIP archives, images, links, and notes) are managed by administrators. Downloaded files are provided for your personal study inside the app—do not redistribute course materials or share temporary signed links.",
          ],
        },
        {
          heading: "7. Availability and changes",
          paragraphs: [
            "The service is provided as configured by its operator across the web app, API server, database, and storage. No uptime guarantee or SLA is published in the app. Features, course content, access rules, and limits may change; the Privacy Policy and these Terms will be updated when behavior changes.",
          ],
        },
        {
          heading: "8. Enforcement",
          paragraphs: [
            "Misuse can result in restricted access, an account block, voided attempts, or account deletion. For questions, appeals, or access requests, contact the administrator or instructor who manages your class.",
          ],
        },
      ]}
    />
  );
}
