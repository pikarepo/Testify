import type { Metadata } from "next";
import {
  BadgeCheck,
  ChartNoAxesCombined,
  CircleHelp,
  ShieldCheck,
  Sparkles,
  Target,
} from "lucide-react";
import Link from "next/link";
import { LandingPreview } from "@/components/landing-preview";
import { LandingStats } from "@/components/landing-stats";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { absoluteUrl, publicPageMetadata, siteDescription, siteName } from "@/lib/seo";
import { cn } from "@/lib/utils";

const features = [
  {
    icon: BadgeCheck,
    title: "Practice or graded",
    description:
      "Warm up with instant-answer practice, or sit a timed, graded test when you are ready.",
    accent: "bg-primary-soft text-primary",
  },
  {
    icon: CircleHelp,
    title: "Feedback that explains",
    description:
      "Review every response with the correct answer, your choice and the concept behind it.",
    accent: "bg-accent text-accent-foreground",
  },
  {
    icon: ChartNoAxesCombined,
    title: "Progress you can see",
    description:
      "Topic and difficulty breakdowns turn every attempt into a clear next step.",
    accent: "bg-success-soft text-success",
  },
];

const steps = [
  { number: "01", title: "Choose your setup", text: "Pick a mode, paper length and topic areas." },
  { number: "02", title: "Take the test", text: "Answer at your pace with a timer and question palette." },
  { number: "03", title: "Review and improve", text: "Study the breakdown and target your weaker concepts." },
];

export const metadata: Metadata = {
  ...publicPageMetadata({
    title: "Practice tests with instant feedback",
    description: siteDescription,
    path: "/",
  }),
  // The root page shares a segment with the layout, so it needs the brand in its own title.
  title: { absolute: `${siteName} — Practice, test, understand` },
};

const structuredData = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: siteName,
  url: absoluteUrl("/"),
  description: siteDescription,
  inLanguage: "en",
};

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, "\\u003c"),
        }}
      />
      <SiteHeader />

      <main className="flex-1 ">
        {/* Hero */}
        <section className="relative overflow-hidden border-b border-border px-15" >
          <div className="grid-dots pointer-events-none absolute inset-0 opacity-60" />
          <div className="pointer-events-none absolute -top-40 right-0 size-[32rem] max-w-full rounded-full bg-primary/10 blur-3xl" />
          <div className="container-page relative grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14 lg:py-28">
            <div className="animate-fade-up space-y-7">
              <Badge variant="primary" className="w-fit px-3 py-1">
                <Sparkles className="size-3.5" />
                Practice. Test. Understand.
              </Badge>
              <h1 className="text-balance text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
                Know what you know,{" "}
                <span className="bg-gradient-to-r from-primary to-secondary-foreground bg-clip-text text-transparent">
                  and what to learn next.
                </span>
              </h1>
              <p className="max-w-xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
                go-quiz brings practice papers, timed tests and honest reporting
                into one calm workspace. Choose your subjects, work through
                questions, and see exactly where you stand.
              </p>
              <div className="space-y-2">
                <div className="grid max-w-md grid-cols-2 gap-2 sm:flex sm:max-w-none sm:gap-3">
                  <Link href="/practice" className={cn(buttonVariants(), "w-full")}>
                    <Target /> Practice
                  </Link>
                  <Link
                    href="/test"
                    className={cn(buttonVariants({ variant: "outline" }), "w-full")}
                  >
                    <ShieldCheck /> Graded test
                  </Link>
                </div>
                <p className="text-xs text-muted-foreground">
                  Practice gives instant feedback. Graded tests are timed and saved as you go.
                </p>
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-2.5 pt-2 text-sm text-muted-foreground sm:grid sm:grid-cols-2">
                {[
                  "Google sign-in",
                  "Class enrollment required",
                  "Instant answer review",
                  "Topic-wise insights",
                ].map((item) => (
                  <span key={item} className="inline-flex items-center gap-2">
                    <BadgeCheck className="size-4 text-success" />
                    {item}
                  </span>
                ))}
              </div>
            </div>

            <div className="animate-pop">
              <LandingPreview />
            </div>
          </div>
        </section>

        <LandingStats />

        {/* Features */}
        <section id="platform" className="container-page py-14 sm:py-24 px-15" >
          <div className="max-w-2xl space-y-3">
            <Badge variant="primary">Why go-quiz</Badge>
            <h2 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
              Built for understanding, not guesswork.
            </h2>
            <p className="text-pretty text-muted-foreground">
              Every screen is designed to help you make a clearer decision about
              what to study next.
            </p>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {features.map((feature) => (
              <Card key={feature.title} className="transition-shadow hover:shadow-md">
                <CardContent className="space-y-4 pt-5">
                  <div className={cn("grid size-11 place-items-center rounded-lg", feature.accent)}>
                    <feature.icon className="size-5" />
                  </div>
                  <h3 className="text-lg font-semibold">{feature.title}</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {feature.description}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section className="container-page  py-14 sm:py-24 px-15">
          <div className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:items-center lg:gap-12">
            <div className="space-y-3">
              <Badge variant="primary">How it works</Badge>
              <h2 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
                A better loop for revision.
              </h2>
              <p className="text-pretty text-muted-foreground">
                A simple routine that turns mistakes into progress instead of
                frustration.
              </p>
            </div>
            <div className="space-y-4">
              {steps.map((step) => (
                <div key={step.number} className="flex gap-4 rounded-xl border border-border bg-card p-4 sm:gap-5 sm:p-5">
                  <span className="text-2xl font-semibold text-primary/40">{step.number}</span>
                  <div>
                    <h3 className="font-semibold">{step.title}</h3>
                    <p className="text-sm text-muted-foreground">{step.text}</p>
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
