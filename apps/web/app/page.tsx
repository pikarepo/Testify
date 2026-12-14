import {
  BadgeCheck,
  BookOpen,
  ChartNoAxesCombined,
  CircleHelp,
  Smartphone,
  Sparkles,
  Target,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LandingPreview } from '@/components/landing-preview';
import { LandingStats } from '@/components/landing-stats';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { getDictionary, getLocale } from '@/lib/i18n';
import { absoluteUrl, publicPageMetadata, siteDescription, siteName } from '@/lib/seo';
import { cn } from '@/lib/utils';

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

const steps = [
  { number: '01', titleKey: 'landing.step1Title', textKey: 'landing.step1Text' },
  { number: '02', titleKey: 'landing.step2Title', textKey: 'landing.step2Text' },
  { number: '03', titleKey: 'landing.step3Title', textKey: 'landing.step3Text' },
];

export const metadata: Metadata = {
  ...publicPageMetadata({
    title: 'Practice tests with instant feedback',
    description: siteDescription,
    path: '/',
  }),
  // The root page shares a segment with the layout, so it needs the brand in its own title.
  title: { absolute: `${siteName} — Practice, test, understand` },
};

const structuredData = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: siteName,
  url: absoluteUrl('/'),
  description: siteDescription,
  inLanguage: 'en',
};

export default async function Home() {
  const dictionary = await getDictionary(await getLocale());
  const t = (key: string) => dictionary[key] ?? key;

  return (
    <div className="flex min-h-screen flex-col">
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD is serialized from trusted server constants; '<' is escaped to prevent script breakout.
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, '\\u003c'),
        }}
      />
      <SiteHeader />

      <main className="flex-1 ">
        {/* Hero */}
        <section className="relative overflow-hidden border-b border-border bg-surface">
          <div className="grid-dots pointer-events-none absolute inset-0 opacity-40" />
          <div className="container-page relative grid items-center gap-10 py-10 sm:py-16 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14 lg:py-24">
            <div className="animate-fade-up space-y-7">
              <Badge variant="primary" className="w-fit px-2.5 py-1 uppercase tracking-[0.02em]">
                <Sparkles className="size-3.5" />
                {t('landing.badge')}
              </Badge>
              <h1 className="text-balance text-[2rem] font-bold leading-[1.08] tracking-[-0.02em] min-[400px]:text-4xl sm:text-5xl sm:leading-[1.05] lg:text-6xl">
                {t('landing.titleStart')}{' '}
                <span className="text-primary">{t('landing.titleEnd')}</span>
              </h1>
              <p className="max-w-xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
                {t('landing.description')}
              </p>
              <div className="space-y-2">
                <div className="grid max-w-md gap-2 min-[400px]:grid-cols-2 sm:flex sm:max-w-none sm:gap-3">
                  <Link href="/practice" className={cn(buttonVariants(), 'w-full')}>
                    <Target /> {t('common.practice')}
                  </Link>
                  <Link
                    href="/content"
                    className={cn(buttonVariants({ variant: 'outline' }), 'w-full')}
                  >
                    <BookOpen /> {t('common.studyContent')}
                  </Link>
                </div>
                <p className="text-xs text-muted-foreground">{t('landing.practiceHint')}</p>
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-2.5 pt-2 text-sm text-muted-foreground sm:grid sm:grid-cols-2">
                {['landing.point1', 'landing.point2', 'landing.point3', 'landing.point4'].map(
                  (key) => (
                    <span key={key} className="inline-flex items-center gap-2">
                      <BadgeCheck className="size-4 text-success" />
                      {t(key)}
                    </span>
                  ),
                )}
              </div>
            </div>

            <div className="animate-pop">
              <LandingPreview />
            </div>
          </div>
        </section>

        <LandingStats />

        {/* Android app */}
        <section
          aria-labelledby="android-home-heading"
          className="border-b border-border bg-surface"
        >
          <div className="container-page py-12 sm:py-20">
            <div className="max-w-2xl space-y-5">
              <Badge variant="primary" className="w-fit px-2.5 py-1 uppercase tracking-[0.02em]">
                <Smartphone className="size-3.5" aria-hidden />
                {t('appHome.badge')}
              </Badge>
              <h2
                id="android-home-heading"
                className="text-balance text-3xl font-bold tracking-[-0.02em] sm:text-4xl"
              >
                {t('appHome.titleStart')}{' '}
                <span className="text-primary">{t('appHome.titleEnd')}</span>
              </h2>
              <p className="max-w-xl text-pretty text-muted-foreground sm:text-lg">
                {t('appHome.description')}
              </p>
              <Link
                href="/android"
                className={cn(buttonVariants({ size: 'lg' }), 'w-full min-[400px]:w-auto')}
              >
                <Smartphone /> {t('appHome.button')}
              </Link>
              <p className="text-xs text-muted-foreground">{t('appHome.note')}</p>
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="platform" className="container-page py-12 sm:py-20">
          <div className="max-w-2xl space-y-3">
            <Badge variant="outline" className="uppercase tracking-[0.02em]">
              {t('landing.whyBadge')}
            </Badge>
            <h2 className="text-balance text-3xl font-bold tracking-[-0.02em] sm:text-4xl">
              {t('landing.whyTitle')}
            </h2>
            <p className="text-pretty text-muted-foreground">{t('landing.whyText')}</p>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {features.map((feature) => (
              <Card
                key={feature.titleKey}
                className="transition-colors duration-150 hover:border-primary/40"
              >
                <CardContent className="space-y-4 pt-5">
                  <div className={cn('grid size-11 place-items-center rounded-lg', feature.accent)}>
                    <feature.icon className="size-5" />
                  </div>
                  <h3 className="text-lg font-semibold">{t(feature.titleKey)}</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {t(feature.descriptionKey)}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section className="container-page py-12 sm:py-20">
          <div className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:items-center lg:gap-12">
            <div className="space-y-3">
              <Badge variant="outline" className="uppercase tracking-[0.02em]">
                {t('landing.howBadge')}
              </Badge>
              <h2 className="text-balance text-3xl font-bold tracking-[-0.02em] sm:text-4xl">
                {t('landing.howTitle')}
              </h2>
              <p className="text-pretty text-muted-foreground">{t('landing.howText')}</p>
            </div>
            <div className="space-y-4">
              {steps.map((step) => (
                <div
                  key={step.number}
                  className="flex gap-4 rounded-lg border border-border bg-card p-4 sm:gap-5 sm:p-5"
                >
                  <span className="text-2xl font-bold tabular-nums text-primary">
                    {step.number}
                  </span>
                  <div>
                    <h3 className="font-semibold">{t(step.titleKey)}</h3>
                    <p className="text-sm text-muted-foreground">{t(step.textKey)}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
