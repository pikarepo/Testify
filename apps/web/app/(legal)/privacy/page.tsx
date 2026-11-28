import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "What go-quiz stores, who can see it, and how the app protects it.",
};

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      updated="29 November 2026"
      intro="This policy describes the data handled by the go-quiz web app and its API. It reflects the features that exist in the app today."
      sections={[
        {
          heading: "1. Who can use the app",
          paragraphs: [
            "Public marketing pages can be viewed without an account. Practice, graded tests, the question bank, topics, results and analytics require a Google sign-in. Students must also have a class selected on their profile before those features are available; administrators are exempt so they can manage the catalog.",
            "Google sign-in is the only sign-in method provided by this app. Email and password login is not enabled.",
          ],
        },
        {
          heading: "2. Account information",
          paragraphs: [
            "When you sign in with Google, the app stores your Google account identifier, email address and a display name in Supabase. It also stores your role (student or administrator), the creation date, and the semester and class selected for you.",
          ],
          bullets: [
            "An administrator can change your display name, role, semester and class.",
            "An administrator can block an account. Blocked accounts are rejected by the API, including the token refresh endpoint.",
            "Bootstrap administrator accounts are protected from being blocked or demoted through the admin interface.",
            "If the administrator has configured an allowed email domain list, students with other email domains are rejected. Administrators bypass that list.",
          ],
        },
        {
          heading: "3. Learning activity",
          paragraphs: [
            "Practice questions and graded tests are generated from the catalog configured by administrators. For each attempt the app stores the questions as they were shown, your selected answers, timing, score, start and submit times, and any draft answers saved while the attempt was in progress.",
          ],
          bullets: [
            "This data powers your results page and the analytics shown to administrators.",
            "Administrators can view student attempts, generate reports and export attempt data as CSV.",
            "Attempt snapshots keep the question text, options and attached media from the time of the attempt, so later catalog edits do not rewrite past results.",
          ],
        },
        {
          heading: "4. Course files and question attachments",
          paragraphs: [
            "Subjects, chapters, topics, questions, assignments, midterms and chapter content are stored in Supabase. Images and PDFs uploaded by administrators are kept in a private Supabase Storage bucket. The API serves them as time-limited signed links (valid for one hour), so the files are not publicly listed.",
          ],
        },
        {
          heading: "5. Browser storage",
          bullets: [
            "Your session access and refresh tokens, plus a cached profile, are stored in your browser's localStorage. Signing out removes that local session.",
            "Your theme preference (light, dark or system) is also stored in localStorage.",
            "The app does not include advertising pixels, third-party analytics scripts or tracking cookies. React Query data lives in memory and is cleared when the page is reloaded.",
          ],
        },
        {
          heading: "6. Who can see your data",
          paragraphs: [
            "Students can see their own profile, attempts and reports. Administrators can see the user list, enrollment, attempts, analytics and CSV exports. There is no public leaderboard or public profile page.",
          ],
        },
        {
          heading: "7. Security controls",
          bullets: [
            "All app traffic uses HTTPS on the deployed domains.",
            "Catalog writes and user management require administrator role checks.",
            "Rate limits apply to every request: a per-user/route budget, a per-IP budget shared across routes, and an overall app-wide budget. Sign-in and test submission have their own stricter route budgets.",
            "Raw database and PostgREST error messages are not returned to browsers.",
          ],
        },
        {
          heading: "8. Retention and your choices",
          paragraphs: [
            "The app does not currently provide a self-service delete button. Data remains in the database until it is changed or removed by an administrator. Blocking an account stops access but does not delete its stored records.",
            "There is no separate contact address published inside the app. For access, correction or removal requests, contact the administrator who manages your account.",
          ],
        },
        {
          heading: "9. Changes to this policy",
          paragraphs: [
            "This page describes the current implementation. If the app's behavior changes, this document will be updated with a new date.",
          ],
        },
      ]}
    />
  );
}
