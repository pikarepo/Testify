import { ArrowLeft, BookOpen, Home, Layers3, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { noIndex } from "@/lib/seo";

export const metadata: Metadata = { title: "Page not found", robots: noIndex };
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const destinations = [
  {
    href: "/practice",
    label: "Practice",
    description: "Untimed sets with answers revealed as you go.",
    icon: BookOpen,
  },
  {
    href: "/test",
    label: "Graded test",
    description: "Timed, saved automatically and graded on submission.",
    icon: ShieldCheck,
  },
  {
    href: "/topics",
    label: "Topics",
    description: "Browse every topic area in the question bank.",
    icon: Layers3,
  },
];

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />

      <main className="relative flex-1 overflow-hidden border-b border-border">
        <div className="grid-dots pointer-events-none absolute inset-0 opacity-60" />
        <div className="pointer-events-none absolute -top-32 left-1/2 size-[28rem] max-w-full -translate-x-1/2 rounded-full bg-primary/10 blur-3xl" />

        <div className="container-page relative flex flex-col items-center py-16 text-center sm:py-24">
          <Badge variant="primary" className="px-3 py-1">
            Error 404
          </Badge>

          <p
            aria-hidden="true"
            className="mt-6 bg-gradient-to-br from-primary to-accent-foreground bg-clip-text text-6xl font-bold leading-none tracking-tight text-transparent sm:text-8xl"
          >
            404
          </p>

          <h1 className="mt-4 text-balance text-2xl font-semibold tracking-tight sm:text-4xl">
            This page took a wrong turn.
          </h1>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-muted-foreground sm:text-base">
            The page you are looking for does not exist, has moved, or the link
            was mistyped. Head back home or pick up where you left off below.
          </p>

          <div className="mt-7 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <Link href="/" className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-auto")}>
              <Home /> Back to home
            </Link>
            <Link
              href="/practice"
              className={cn(buttonVariants({ variant: "outline", size: "lg" }), "w-full sm:w-auto")}
            >
              <ArrowLeft /> Start practising
            </Link>
          </div>

          <div className="mt-12 grid w-full gap-3 sm:grid-cols-3">
            {destinations.map((destination) => (
              <Link key={destination.href} href={destination.href} className="group">
                <Card className="h-full text-left transition-shadow group-hover:shadow-md">
                  <CardContent className="flex items-start gap-3 pt-5">
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
                      <destination.icon className="size-5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block font-semibold">{destination.label}</span>
                      <span className="block text-xs leading-relaxed text-muted-foreground sm:text-sm">
                        {destination.description}
                      </span>
                    </span>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
