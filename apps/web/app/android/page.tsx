import {
  BadgeCheck,
  ChartNoAxesCombined,
  ChevronDown,
  CircleHelp,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import type { Metadata } from 'next';
import Image from 'next/image';
import { AndroidDownloadCard } from '@/components/android-download';
import { AndroidPreview } from '@/components/android-preview';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { DOWNLOAD_PATH } from '@/lib/android-release';
import { getDictionary, getLocale } from '@/lib/i18n';
import { absoluteUrl, publicPageMetadata, siteDescription, siteName } from '@/lib/seo';

const description =
  'Download the Go Quiz Android app for phones and tablets. Practice MCQs, take timed graded tests, and see topic-wise feedback.';

export const metadata: Metadata = {
  ...publicPageMetadata({
    title: 'Download the Android app',
    description,
    path: '/android',
  }),
  appleWebApp: { capable: true, title: siteName },
};
const features = [
  {
    icon: BadgeCheck,
    titleKey: 'landing.feature1Title',
    descriptionKey: 'landing.feature1Description',
    accent: 'bg-primary-soft text-primary',
  },
  {
    icon: CircleHelp,
    titleKey: 'landing.feature2Title',
    descriptionKey: 'landing.feature2Description',
    accent: 'bg-accent text-accent-foreground',
  },
  {
    icon: ChartNoAxesCombined,
    titleKey: 'landing.feature3Title',
    descriptionKey: 'landing.feature3Description',
    accent: 'bg-success-soft text-success',
  },
];

function absoluteDownloadUrl(): string {
  return new URL(DOWNLOAD_PATH, absoluteUrl('/')).toString();
}

const structuredData = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'Go Quiz',
  alternateName: siteName,
  description: siteDescription,
  applicationCategory: 'Education',
  operatingSystem: 'Android',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  downloadUrl: absoluteDownloadUrl(),
  author: { '@type': 'Organization', name: siteName },
  publisher: { '@type': 'Organization', name: siteName },
};

export default async function AndroidPage() {
  const dictionary = await getDictionary(await getLocale());
  const t = (key: string) => dictionary[key] ?? key;

  const facts = [
    { label: t('android.developerLabel'), value: siteName },
    { label: t('android.categoryLabel'), value: t('android.categoryValue') },
    { label: t('android.platformLabel'), value: t('android.platformValue') },
  ];

  const installSteps = [
    'android.installStep1',
    'android.installStep2',
    'android.installStep3',
    'android.installStep4',
    'android.installStep5',
  ];

  return (
    <div className="flex min-h-screen flex-col">
      <script type="application/ld+json">
        {JSON.stringify(structuredData).replace(/</g, '\\u003c')}
      </script>
      <SiteHeader />

      <main className="flex-1">
        {/* App header */}
        <section className="border-b border-border bg-surface">
          <div className="container-page py-10 sm:py-14">
            <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:gap-7">
              <Image
                src="/android-icon.png"
                alt="Go Quiz app icon"
                width={112}
                height={112}
                priority
                className="size-24 shrink-0 rounded-[1.4rem] shadow-lift sm:size-28"
              />
              <div className="min-w-0 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="primary">
                    <Smartphone className="size-3.5" aria-hidden />
                    {t('android.badge')}
                  </Badge>
                  <Badge variant="outline">{t('android.categoryValue')}</Badge>
                </div>
                <h1 className="text-balance text-3xl font-bold tracking-[-0.02em] sm:text-4xl">
                  Go Quiz
                </h1>
                <p className="max-w-xl text-pretty text-muted-foreground">{description}</p>
                <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
                  {facts.map((fact) => (
                    <div key={fact.label}>
                      <dt className="text-xs text-muted-foreground">{fact.label}</dt>
                      <dd className="font-semibold">{fact.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
          </div>
        </section>

        {/* Download */}
        <section
          aria-labelledby="android-download-heading"
          className="container-page py-10 sm:py-14"
        >
          <div className="grid items-start gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:gap-12">
            <div className="space-y-4">
              <h2
                id="android-download-heading"
                className="text-2xl font-bold tracking-[-0.02em] sm:text-3xl"
              >
                {t('android.downloadTitle')}
              </h2>
              <p className="max-w-xl text-pretty text-muted-foreground">
                {t('android.downloadText')}
              </p>
              <AndroidDownloadCard />
              <p className="flex items-start gap-2 text-sm text-muted-foreground">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                <span>{t('android.securityText')}</span>
              </p>
            </div>

            <div className="space-y-3">
              <h2 className="text-2xl font-bold tracking-[-0.02em] sm:text-3xl">
                {t('android.previewTitle')}
              </h2>
              <AndroidPreview />
            </div>
          </div>
        </section>

        {/* About + features */}
        <section className="border-t border-border bg-surface">
          <div className="container-page space-y-10 py-10 sm:py-14">
            <div className="max-w-2xl space-y-3">
              <h2 className="text-2xl font-bold tracking-[-0.02em] sm:text-3xl">
                {t('android.aboutTitle')}
              </h2>
              <p className="text-pretty text-muted-foreground">{t('android.aboutText')}</p>
            </div>
            <div>
              <h2 className="text-xl font-bold tracking-[-0.02em]">{t('android.featuresTitle')}</h2>
              <div className="mt-5 grid gap-5 md:grid-cols-3">
                {features.map((feature) => (
                  <Card
                    key={feature.titleKey}
                    className="transition-colors duration-150 hover:border-primary/40"
                  >
                    <CardContent className="space-y-4 pt-5">
                      <div
                        className={`grid size-11 place-items-center rounded-lg ${feature.accent}`}
                      >
                        <feature.icon className="size-5" aria-hidden />
                      </div>
                      <h3 className="text-lg font-semibold">{t(feature.titleKey)}</h3>
                      <p className="text-sm leading-relaxed text-muted-foreground">
                        {t(feature.descriptionKey)}
                      </p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Install guide + security */}
        <section className="container-page py-10 sm:py-14">
          <div className="grid items-start gap-8 lg:grid-cols-2 lg:gap-12">
            <div className="space-y-4">
              <h2 className="text-2xl font-bold tracking-[-0.02em]">{t('android.installTitle')}</h2>
              <details className="group rounded-lg border border-border bg-card" open>
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                  {t('android.installToggle')}
                  <ChevronDown
                    className="size-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
                    aria-hidden
                  />
                </summary>
                <ol className="list-decimal space-y-2.5 border-t border-border px-4 py-4 pl-9 text-sm leading-relaxed text-muted-foreground sm:px-5 sm:pl-10">
                  {installSteps.map((key) => (
                    <li key={key}>{t(key)}</li>
                  ))}
                </ol>
                <p className="border-t border-border px-4 py-3.5 text-sm leading-relaxed text-muted-foreground sm:px-5">
                  {t('android.installNote')}
                </p>
              </details>
            </div>

            <div className="space-y-4">
              <h2 className="text-2xl font-bold tracking-[-0.02em]">
                {t('android.securityTitle')}
              </h2>
              <Card>
                <CardContent className="space-y-3 pt-5 text-sm leading-relaxed text-muted-foreground">
                  <p className="flex items-start gap-2">
                    <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                    <span>{t('android.securityText')}</span>
                  </p>
                  <p>{t('android.installNote')}</p>
                </CardContent>
              </Card>
              <h2 className="pt-2 text-xl font-bold tracking-[-0.02em]">
                {t('android.releaseTitle')}
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {t('android.releaseNote')}
              </p>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
