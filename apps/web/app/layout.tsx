import type { Metadata, Viewport } from 'next';
import {
  Cormorant_Garamond,
  Geist,
  Geist_Mono,
  Noto_Color_Emoji,
  Noto_Nastaliq_Urdu,
} from 'next/font/google';
import { Suspense } from 'react';
import { InlineScript } from '@/components/inline-script';
import { LocaleProvider } from '@/components/locale-provider';
import { Providers } from '@/components/providers';
import { getDictionary, getLocale, localeDirection, localeHtmlLang } from '@/lib/i18n';
import { siteDescription, siteName, siteUrl } from '@/lib/seo';
import './globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
  display: 'swap',
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
  display: 'swap',
  // Code faces are rarely above the fold; do not compete with the hero font.
  preload: false,
});

// Thin school serif - lightweight, elegant serif for headings and special text
const thinSchool = Cormorant_Garamond({
  variable: '--font-thin-school',
  subsets: ['latin'],
  weight: ['300', '400'],
  display: 'swap',
  preload: false,
});

// Urdu/Arabic shaping and colour emoji are not covered by the Latin-only
// Geist faces. next/font self-hosts these and supplies unicode-range rules.
const urdu = Noto_Nastaliq_Urdu({
  variable: '--font-urdu',
  subsets: ['arabic', 'latin'],
  display: 'swap',
  preload: false,
});

const emoji = Noto_Color_Emoji({
  variable: '--font-emoji',
  weight: '400',
  subsets: ['emoji'],
  display: 'swap',
  preload: false,
});

export const metadata: Metadata = {
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION,
  },
  metadataBase: siteUrl,
  title: {
    default: 'Practice, test, understand',
    template: `%s · ${siteName}`,
  },
  description: siteDescription,
  applicationName: siteName,
  category: 'Education',
  keywords: [
    'practice tests',
    'MCQ practice',
    'graded tests',
    'online quiz',
    'topic-wise progress',
    'student revision',
  ],
  openGraph: {
    type: 'website',
    siteName,
    title: `${siteName} — Practice, test, understand`,
    description: siteDescription,
    locale: 'en_US',
  },
  twitter: {
    card: 'summary_large_image',
    title: `${siteName} — Practice, test, understand`,
    description: siteDescription,
  },
  robots: { index: true, follow: true },

};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Required for env(safe-area-inset-*) utilities to resolve on notched devices.
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fafafa' },
    { media: '(prefers-color-scheme: dark)', color: '#1a1c26' },
  ],
};

const themeScript = `try{var t=localStorage.getItem('theme');var d=t==='dark'||t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches;document.documentElement.classList.toggle('dark',d);document.documentElement.style.colorScheme=d?'dark':'light'}catch(e){}`;
const localeScript = `try{var m=document.cookie.match(/(?:^|;\\s*)locale=([^;]+)/);if(m&&m[1]==='ur'){document.documentElement.lang='ur';document.documentElement.dir='rtl'}}catch(e){}`;

async function LocaleShell({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const dictionary = await getDictionary(locale);

  return (
    <LocaleProvider locale={locale} dictionary={dictionary}>
      <Providers>{children}</Providers>
    </LocaleProvider>
  );
}

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html
      lang={localeHtmlLang('en')}
      dir={localeDirection('en')}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${thinSchool.variable} ${urdu.variable} ${emoji.variable} h-full antialiased`}
    >
      <head>
        <InlineScript html={themeScript} />
        <InlineScript html={localeScript} />
      </head>
      <body className="min-h-full flex flex-col ">
        <Suspense fallback={null}>
          <LocaleShell>{children}</LocaleShell>
        </Suspense>
      </body>
    </html>
  );
}
