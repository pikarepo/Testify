import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  ChartNoAxesCombined,
  CircleHelp,
  Sparkles,
  Timer,
} from "lucide-react";
import Link from "next/link";
import { BlueprintTopics } from "@/components/blueprint-topics";
import { LandingPreview } from "@/components/landing-preview";
import { LandingStats } from "@/components/landing-stats";
import { GoogleSignInButton } from "@/components/google-sign-in-button";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />

      <main className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden border-b border-border">
          <div className="grid-dots pointer-events-none absolute inset-0 opacity-60" />
          <div className="pointer-events-none absolute -top-40 right-0 size-[32rem] rounded-full bg-primary/10 blur-3xl" />
          <div className="container-page relative grid items-center gap-14 py-20 lg:grid-cols-[1.05fr_0.95fr] lg:py-28">
            <div className="animate-fade-up space-y-7">
              <Badge variant="primary" className="w-fit px-3 py-1">
                <Sparkles className="size-3.5" />
                Practice. Test. Understand.
              </Badge>
              <h1 className="text-balance text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
                Know what you know,{" "}
                <span className="bg-gradient-to-r from-primary to-accent-foreground bg-clip-text text-transparent">
                  and what to learn next.
                </span>
              </h1>
              <p className="max-w-xl text-lg leading-relaxed text-muted-foreground">
                Testify brings practice papers, timed tests and honest reporting
                into one calm workspace. Choose your subjects, work through
                questions, and see exactly where you stand.
              </p>
              <div className="flex flex-col gap-3 sm:flex-row">
                <Link href="/practice" className={cn(buttonVariants({ size: "lg" }))}>
                  Start practising <ArrowRight />
                </Link>
                <Link
                  href="/test"
                  className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
                >
                  Take a graded test
                </Link>
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-2 pt-2 text-sm text-muted-foreground">
                {["Practice without signing in", "Instant answer review", "Topic-wise insights"].map(
                  (item) => (
                    <span key={item} className="inline-flex items-center gap-2">
                      <BadgeCheck className="size-4 text-success" />
                      {item}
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
        <section id="platform" className="container-page py-20 sm:py-24">
          <div className="max-w-2xl space-y-3">
            <Badge variant="primary">Why Testify</Badge>
            <h2 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
              Built for understanding, not guesswork.
            </h2>
            <p className="text-muted-foreground">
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

        {/* Topics from the shared SDK */}
        <section className="border-y border-border bg-surface py-20 sm:py-24">
          <div className="container-page">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-3">
                <Badge variant="primary">Question bank</Badge>
                <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
                  Choose an area to focus on.
                </h2>
                <p className="max-w-xl text-muted-foreground">
                  Topic areas come straight from your question bank, so the
                  platform always reflects what you actually study.
                </p>
              </div>
              <Link
                href="/topics"
                className={cn(buttonVariants({ variant: "outline" }), "w-fit")}
              >
                Browse all topics <ArrowRight />
              </Link>
            </div>
            <div className="mt-10">
              <BlueprintTopics />
            </div>
          </div>
        </section>

        {/* How it works */}
        <section className="container-page py-20 sm:py-24">
          <div className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:items-center">
            <div className="space-y-3">
              <Badge variant="primary">How it works</Badge>
              <h2 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
                A better loop for revision.
              </h2>
              <p className="text-muted-foreground">
                A simple routine that turns mistakes into progress instead of
                frustration.
              </p>
              <Link href="/practice" className={cn(buttonVariants(), "mt-4 w-fit")}>
                Try a practice set <ArrowRight />
              </Link>
            </div>
            <div className="space-y-4">
              {steps.map((step) => (
                <div key={step.number} className="flex gap-5 rounded-xl border border-border bg-card p-5">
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
