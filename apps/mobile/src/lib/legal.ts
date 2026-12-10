import { storageAdapter } from 'app-frontend';

/**
 * Legal documents mirrored from the web app (apps/web/app/(legal)/terms and
 * /privacy) so the Android app shows the same text without a network fetch.
 * Keep the two in sync when either changes.
 */
export interface LegalSection {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
}

export interface LegalDocument {
  title: string;
  updated: string;
  intro: string;
  sections: LegalSection[];
}

export const TERMS_DOCUMENT: LegalDocument = {
  title: 'Terms and Conditions',
  updated: '1 December 2026',
  intro:
    'These terms explain the rules for using the app, accessing classes, and taking part in learning activities. They describe the current behavior of the service.',
  sections: [
    {
      heading: '1. Using the app',
      paragraphs: [
        'You may browse learning content and student pages without creating an account. To access class-specific content, you must enter a valid class access code provided by an administrator or instructor.',
        'When you use the app as a guest, your learning activity stays on your device unless you choose to sign in. By using the service, you agree to follow these terms and use the app responsibly.',
      ],
    },
    {
      heading: '2. Accounts and class access',
      paragraphs: [
        'Signing in is optional. An account can help keep your learning progress connected to you, while guest access is designed for quick use on a single device.',
        'Class access codes are meant for authorized learners only. Do not share, publish, or misuse a class code. Administrators may issue, rotate, disable, or replace codes when needed.',
      ],
      bullets: [
        'Use your own account if you choose to sign in.',
        'Use only class codes you were given permission to use.',
        'Tell an administrator if you believe a code or account has been used improperly.',
      ],
    },
    {
      heading: '3. Practice, tests, and results',
      paragraphs: [
        'The app may offer practice activities, graded tests, assignments, study content, and progress views. Practice feedback is for learning, while graded results reflect submitted attempts according to the rules configured by your class or administrator.',
        'Some answers, especially written responses, may require manual review before a final result is available. Attempt limits, timing, availability, and scoring rules may vary by class or assessment.',
      ],
    },
    {
      heading: '4. Acceptable use',
      paragraphs: [
        'You agree not to misuse the service or interfere with other learners, instructors, or administrators.',
      ],
      bullets: [
        'Do not attempt to bypass access controls, class restrictions, or assessment rules.',
        'Do not scrape, copy, redistribute, or automate access to questions, answers, or study materials without permission.',
        'Do not upload harmful content, disrupt the service, or attempt unauthorized access to accounts or data.',
        'Do not use the app in a way that violates applicable laws, school policies, or instructor instructions.',
      ],
    },
    {
      heading: '5. Content and materials',
      paragraphs: [
        'Questions, study materials, assignments, and other learning content are provided for educational use within the app. Unless you have permission, you may not republish, sell, or distribute that content outside the service.',
        'If you submit written answers or other input, you are responsible for making sure it is appropriate and does not violate someone else\u2019s rights.',
      ],
    },
    {
      heading: '6. Availability and changes',
      paragraphs: [
        'We aim to keep the app available and reliable, but the service may change, be interrupted, or be updated at any time. Features, content, access rules, and limits may be added, removed, or modified.',
        'These terms may also be updated when the service changes. The date at the top of this page shows when the terms were last updated.',
      ],
    },
    {
      heading: '7. Enforcement and contact',
      paragraphs: [
        'If these terms are violated, access may be limited, class access may be removed, attempts may be reviewed, or account access may be restricted by an administrator.',
        'For questions about access, content, or these terms, contact the administrator or instructor responsible for your class.',
      ],
    },
  ],
};

export const PRIVACY_DOCUMENT: LegalDocument = {
  title: 'Privacy Policy',
  updated: '1 December 2026',
  intro:
    'This policy explains what information the app handles, where it is stored, and how it is used to provide learning, class access, and account features.',
  sections: [
    {
      heading: '1. Information we handle',
      paragraphs: [
        'The app handles information needed to provide class access, learning content, practice, tests, and progress. The exact information depends on whether you use the app as a guest or sign in.',
      ],
      bullets: [
        'Account information: if you sign in, we may store your name, email address, role, and class-related details.',
        'Class access information: class codes and class membership details used to confirm access to the right materials.',
        'Learning activity: assignments, attempts, answers, scores, progress, and feedback, depending on how your class uses the app.',
        'Device/browser information: local app data such as guest class access, guest activity, preferences, and downloaded study files stored on your device.',
      ],
    },
    {
      heading: '2. Guest use and signed-in use',
      paragraphs: [
        'You can use student learning features without creating an account. When you use the app as a guest, your class access and learning activity are kept on your device so you can continue studying there.',
        'If you sign in, some information may be saved to your account so it can be available across sessions and managed by your class or administrator. Signing in is optional unless your instructor or administrator requires it for a specific workflow.',
      ],
    },
    {
      heading: '3. How information is used',
      paragraphs: ['Information is used to operate the app and support learning.'],
      bullets: [
        'To verify class access and show the correct subjects, content, and assessments.',
        'To save or restore learning progress, attempts, and results where supported.',
        'To let administrators manage classes, content, access, and reviews.',
        'To keep the service secure, prevent misuse, and fix problems.',
      ],
    },
    {
      heading: '4. Who can see your information',
      paragraphs: [
        'Your information is only shown to people who need it for the service to work. Students generally see their own content and progress. Administrators and authorized instructors may see class and student information needed to manage learning, review work, or provide support.',
        'We do not sell personal information. Information may be processed by service providers that help operate the app, such as hosting, authentication, storage, or infrastructure services, only as needed to provide the service.',
      ],
    },
    {
      heading: '5. Storage, security, and retention',
      paragraphs: [
        'We take reasonable steps to protect information, but no system can be guaranteed completely secure. Access controls, authentication, and service protections are used to reduce risk.',
        'Information is kept for as long as needed to provide the service, support class operations, maintain records, or meet legal or administrative requirements. Guest data stored on your device remains there until you clear it or remove it from the device/browser.',
      ],
    },
    {
      heading: '6. Your choices',
      paragraphs: [
        'You can choose whether to use the app as a guest or sign in where available. You can also clear browser-stored guest data by removing site data from your device/browser.',
        'For account, class, or data requests, contact the administrator or instructor responsible for your class. They can advise what changes or removals are possible for your account or records.',
      ],
    },
    {
      heading: '7. Changes to this policy',
      paragraphs: [
        'This policy may be updated as the app changes. The date at the top of this page shows when it was last updated.',
      ],
    },
  ],
};

/**
 * Consent is remembered on this device once the user ticks the box on the
 * first screen. It is a UI gate only: the backend does not receive or store
 * per-user legal acceptance.
 */
const CONSENT_KEY = 'go-quiz:legal-consent';

export function hasAcceptedLegal(): boolean {
  return storageAdapter.getItem(CONSENT_KEY) === 'accepted';
}

export function acceptLegal(): void {
  storageAdapter.setItem(CONSENT_KEY, 'accepted');
}
