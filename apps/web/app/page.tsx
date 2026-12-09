import {
  BadgeCheck,
  BookOpen,
  ChartNoAxesCombined,
  CircleHelp,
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
        <section className="relative overflow-hidden border-b border-border">
          <div className="grid-dots pointer-events-none absolute inset-0 opacity-60" />
          <div className="pointer-events-none absolute -top-40 right-0 size-[32rem] max-w-full rounded-full bg-primary/10 blur-3xl" />
          <div className="container-page relative grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14 lg:py-28">
            <div className="animate-fade-up space-y-7">
              <Badge variant="primary" className="w-fit px-3 py-1">
                <Sparkles className="size-3.5" />
                {t('landing.badge')}
              </Badge>
              <h1 className="text-balance text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
                {t('landing.titleStart')}{' '}
                <span className="bg-gradient-to-r from-primary to-secondary-foreground bg-clip-text text-transparent">
                  {t('landing.titleEnd')}
                </span>
              </h1>
              <p className="max-w-xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
                {t('landing.description')}
              </p>
              <div className="space-y-2">
                <div className="grid max-w-md grid-cols-2 gap-2 sm:flex sm:max-w-none sm:gap-3">
                  <Link href="/practice" className={cn(buttonVariants(), 'w-full')}>
                    <Target /> {t('common.practice')}
                  </Link>
                  <Link
                    href="/content"
                    className={cn(buttonVariants({ variant: 'success' }), 'w-full')}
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

        {/* Features */}
        <section id="platform" className="container-page py-14 sm:py-24">
          <div className="max-w-2xl space-y-3">
            <Badge variant="primary">{t('landing.whyBadge')}</Badge>
            <h2 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
              {t('landing.whyTitle')}
            </h2>
            <p className="text-pretty text-muted-foreground">{t('landing.whyText')}</p>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {features.map((feature) => (
              <Card key={feature.titleKey} className="transition-shadow hover:shadow-md">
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
        <section className="container-page py-14 sm:py-24">
          <div className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:items-center lg:gap-12">
            <div className="space-y-3">
              <Badge variant="primary">{t('landing.howBadge')}</Badge>
              <h2 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
                {t('landing.howTitle')}
              </h2>
              <p className="text-pretty text-muted-foreground">{t('landing.howText')}</p>
            </div>
            <div className="space-y-4">
              {steps.map((step) => (
                <div
                  key={step.number}
                  className="flex gap-4 rounded-xl border border-border bg-card p-4 sm:gap-5 sm:p-5"
                >
                  <span className="text-2xl font-semibold tabular-nums text-primary/90">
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
