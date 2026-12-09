import { ArrowLeft, CalendarClock } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';

export interface LegalSection {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
  paragraphClass?: string;
  headingClass?: string;
  bulletClass?: string;
}

interface LegalPageProps {
  title: string;
  intro: string;
  updated: string;
  sections: LegalSection[];
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export function LegalPage({ title, intro, updated, sections }: LegalPageProps) {
  const defaultParagraphClass = 'text-pretty text-[15px] leading-7 text-foreground/85 sm:text-base';
  const defaultHeadingClass = 'text-lg font-semibold tracking-tight text-foreground sm:text-xl';
  const defaultBulletClass = '';

  return (
    <main className="flex-1">
      <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8 lg:py-16">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary-soft hover:text-primary sm:min-h-9 sm:py-1.5"
        >
          <ArrowLeft className="size-4" /> Back to home
        </Link>

        <div className="mt-8 lg:grid lg:grid-cols-[minmax(0,1fr)_14rem] lg:gap-12">
          <article className="mx-auto w-full max-w-2xl lg:mx-0">
            <header className="space-y-4 border-b border-border pb-8">
              <Badge variant="muted" className="w-fit gap-1.5 px-2.5 py-1">
                <CalendarClock className="size-3.5" />
                Last updated {updated}
              </Badge>
              <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
                {title}
              </h1>
              <p className="text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
                {intro}
              </p>
            </header>

            <div className="mt-10 space-y-9">
              {sections.map((section) => (
                <section
                  key={section.heading}
                  id={slugify(section.heading)}
                  className="scroll-mt-24"
                >
                  <h2
                    className={`${section.headingClass || defaultHeadingClass} text-lg sm:text-xl`}
                  >
                    {section.heading}
                  </h2>
                  <div className="mt-3 space-y-3">
                    {section.paragraphs?.map((paragraph) => (
                      <p
                        key={paragraph}
                        className={section.paragraphClass || defaultParagraphClass}
                      >
                        {paragraph}
                      </p>
                    ))}
                    {section.bullets && (
                      <ul className="list-disc space-y-2.5 pl-5 text-[15px] leading-7 text-foreground/85 marker:text-primary/60 sm:text-base">
                        {section.bullets.map((bullet) => (
                          <li
                            key={bullet}
                            className={`pl-1 ${section.bulletClass || defaultBulletClass}`.trim()}
                          >
                            {bullet}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </section>
              ))}
            </div>

            <p className="mt-14 rounded-xl border border-border/60 bg-surface px-4 py-3 text-sm leading-relaxed text-muted-foreground">
              This document describes how the application is operated today and may be updated as
              features change.
            </p>
          </article>

          <aside className="hidden lg:block" aria-label="On this page">
            <nav className="sticky top-20 space-y-3">
              <p className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:text-sm">
                On this page
              </p>
              <ol className="space-y-1 border-l border-border">
                {sections.map((section) => (
                  <li key={section.heading}>
                    <a
                      href={`#${slugify(section.heading)}`}
                      className="-ml-px flex min-h-11 items-center border-l border-transparent pl-3 text-sm leading-snug text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground lg:min-h-0 lg:py-1.5"
                    >
                      {section.heading}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          </aside>
        </div>
      </div>
    </main>
  );
}
