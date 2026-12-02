import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";
import { publicPageMetadata } from "@/lib/seo";

export const metadata: Metadata = publicPageMetadata({
  title: "Privacy Policy",
  description: "What the app stores, who can see it, and how data is handled.",
  path: "/privacy",
});

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      updated="1 December 2026"
      intro="This policy explains what information the app handles, where it is stored, and how it is used to provide learning, class access, and account features."
      sections={[
        {
          heading: "1. Information we handle",
          paragraphs: [
            "The app handles information needed to provide class access, learning content, practice, tests, and progress. The exact information depends on whether you use the app as a guest or sign in.",
          ],
          bullets: [
            "Account information: if you sign in, we may store your name, email address, role, and class-related details.",
            "Class access information: class codes and class membership details used to confirm access to the right materials.",
            "Learning activity: assignments, attempts, answers, scores, progress, and feedback, depending on how your class uses the app.",
            "Device/browser information: local app data such as guest class access, guest activity, preferences, and downloaded study files stored on your device.",
          ],
        },
        {
          heading: "2. Guest use and signed-in use",
          paragraphs: [
            "You can use student learning features without creating an account. When you use the app as a guest, your class access and learning activity are kept on your device so you can continue studying there.",
            "If you sign in, some information may be saved to your account so it can be available across sessions and managed by your class or administrator. Signing in is optional unless your instructor or administrator requires it for a specific workflow.",
          ],
        },
        {
          heading: "3. How information is used",
          paragraphs: [
            "Information is used to operate the app and support learning.",
          ],
          bullets: [
            "To verify class access and show the correct subjects, content, and assessments.",
            "To save or restore learning progress, attempts, and results where supported.",
            "To let administrators manage classes, content, access, and reviews.",
            "To keep the service secure, prevent misuse, and fix problems.",
          ],
        },
        {
          heading: "4. Who can see your information",
          paragraphs: [
            "Your information is only shown to people who need it for the service to work. Students generally see their own content and progress. Administrators and authorized instructors may see class and student information needed to manage learning, review work, or provide support.",
            "We do not sell personal information. Information may be processed by service providers that help operate the app, such as hosting, authentication, storage, or infrastructure services, only as needed to provide the service.",
          ],
        },
        {
          heading: "5. Storage, security, and retention",
          paragraphs: [
            "We take reasonable steps to protect information, but no system can be guaranteed completely secure. Access controls, authentication, and service protections are used to reduce risk.",
            "Information is kept for as long as needed to provide the service, support class operations, maintain records, or meet legal or administrative requirements. Guest data stored on your device remains there until you clear it or remove it from the device/browser.",
          ],
        },
        {
          heading: "6. Your choices",
          paragraphs: [
            "You can choose whether to use the app as a guest or sign in where available. You can also clear browser-stored guest data by removing site data from your device/browser.",
            "For account, class, or data requests, contact the administrator or instructor responsible for your class. They can advise what changes or removals are possible for your account or records.",
          ],
        },
        {
          heading: "7. Changes to this policy",
          paragraphs: [
            "This policy may be updated as the app changes. The date at the top of this page shows when it was last updated.",
          ],
        },
      ]}
    />
  );
}
