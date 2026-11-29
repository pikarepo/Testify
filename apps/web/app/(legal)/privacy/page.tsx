import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";
import { publicPageMetadata } from "@/lib/seo";

export const metadata: Metadata = publicPageMetadata({
  title: "Privacy Policy",
  description: "What go-quiz stores, who can see it, and how the app protects it.",
  path: "/privacy",
});

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      updated="29 November 2026"
      intro="This policy describes the data handled by the go-quiz web app and its server. It reflects the features that exist in the app today."
      sections={[
        {
          heading: "1. Where your information goes",
          paragraphs: [
            "go-quiz has a website and a server. The website shows you the pages. The server checks who you are, applies the access rules, grades tests and saves results. Your device never reads the database directly: every request goes through the server.",
            "The information described below is kept in our database, in our private file storage, in your browser, or with Google, which handles sign-in.",
          ],
          bullets: [
            "Our database: account details, test attempts and answers, course content, and settings chosen by administrators.",
            "Our file storage: pictures and PDFs uploaded by administrators, shared only through links that expire after one hour.",
            "Google: handles sign-in and account recovery. We receive your Google account identifier, email address and display name, but never your Google password.",
            "Your browser: session details and your theme choice are saved on your device.",
            "Our servers: short-lived request counters used to limit heavy use, keyed by your account or your device's network address (IP address).",
          ],
        },
        {
          heading: "2. Who can use the app",
          paragraphs: [
            "Public marketing pages can be viewed without an account. Practice, graded tests, the question bank, topics, results and analytics require a Google sign-in. Students must also have a class selected on their profile before those features are available; administrators are exempt so they can manage the course content.",
            "Google sign-in is the only sign-in method provided by this app. Email and password login is not enabled.",
          ],
        },
        {
          heading: "3. Account information",
          paragraphs: [
            "Signing in with Google creates an account record in our database. It stores your Google account identifier, email address, display name, role (student or administrator), creation date, and the semester and class selected for you.",
          ],
          bullets: [
            "An administrator can change your display name, role, semester and class.",
            "An administrator can block an account. The list of blocked accounts is kept in our database and is rejected by the server, including when an expired session is renewed.",
            "The first administrator accounts are protected from being blocked or demoted through the admin interface.",
            "If an administrator has set a list of allowed email domains, also kept in our database, students with other email domains are refused access. Administrators are exempt from that list.",
          ],
        },
        {
          heading: "4. Learning activity",
          paragraphs: [
            "Practice questions and graded tests are built from the course content set up by administrators. For each graded test we save the questions exactly as they were shown to you, your selected answers, time spent on each question, score, start and finish times, the deadline, and any answers you saved while the test was in progress.",
          ],
          bullets: [
            "This data powers your results page and the reports shown to administrators.",
            "Administrators can view student attempts, generate reports and download attempt data as a spreadsheet file.",
            "Saved test questions keep the text, options and attached media from the time of the test, so later edits to course content do not rewrite past results.",
          ],
        },
        {
          heading: "5. Course files and attachments",
          paragraphs: [
            "Subjects, chapters, topics, questions, quizzes and exam periods are kept in our database. Pictures and PDFs uploaded by administrators are kept in private file storage. The server gives your browser a link that expires after one hour, so the files cannot be found or listed publicly.",
          ],
        },
        {
          heading: "6. Information saved in your browser",
          bullets: [
            "Your session details, which keep you signed in, and a copy of your profile are saved in your browser. Signing out removes the session.",
            "Your theme preference (light, dark or system) is also saved in your browser.",
            "The app does not include advertising trackers, third-party analytics or tracking cookies. Page data is held only in memory and is cleared when the page is reloaded.",
          ],
        },
        {
          heading: "7. Who can see your information",
          paragraphs: [
            "Students can see their own profile, attempts and reports. Administrators can see the user list, class enrollment, attempts, reports and downloaded data. There is no public leaderboard or public profile page.",
            "Only the server reads or changes the database, and it checks roles and class membership first. Visitors cannot use the website to read another user's records.",
          ],
        },
        {
          heading: "8. How the app protects your information",
          bullets: [
            "Connections to the app are encrypted.",
            "The database access key stays on the server; your browser never receives it.",
            "Changes to course content and user accounts require administrator rights.",
            "Request limits apply to everyone: one budget per account, one shared per network address, and one overall. Sign-in and test submission have stricter limits.",
            "Sign-in details are cleared from the address bar as soon as the session is saved.",
            "Technical database errors are not shown to users.",
          ],
        },
        {
          heading: "9. Retention and your choices",
          paragraphs: [
            "The app does not currently provide a self-service delete button. Data remains in our database until it is changed or removed by an administrator. Blocking an account stops access but does not delete its stored records.",
            "There is no separate contact address published inside the app. For access, correction or removal requests, contact the administrator who manages your account.",
          ],
        },
        {
          heading: "10. Changes to this policy",
          paragraphs: [
            "This page describes the current implementation. If the app's behavior changes, this document will be updated with a new date.",
          ],
        },
      ]}
    />
  );
}
