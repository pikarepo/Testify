"use client";

import { beginGoogleSignIn } from "app-frontend";
import { LayoutDashboard, LogIn, LogOut } from "lucide-react";
import Link from "next/link";
import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button, buttonVariants } from "@/components/ui/button";
import { useAuthView } from "@/lib/use-auth-view";

/** Minimal top bar: brand on the left, page title and account on the right. */
export function SiteHeader() {
  const { signedIn, profile, signOut, signingOut } = useAuthView();
  const firstName = profile?.fullName?.trim().split(/\s+/)[0];

  return (
    <header className="sticky top-0 px-15 z-40 w-full border-b border-border/70 bg-background/85 backdrop-blur-xl">
      <div className="container-page flex h-14 items-center justify-between gap-2 sm:h-12 sm:gap-4">
        <Brand />

        <div className="flex items-center gap-1 sm:gap-2">
          <span className="hidden text-xs font-medium text-muted-foreground sm:inline">
            Learning workspace
          </span>
          <ThemeToggle />
          <Link
            href="/dashboard"
            aria-label="Dashboard"
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            <LayoutDashboard />
            <span className="hidden sm:inline">Dashboard</span>
          </Link>
          {signedIn ? (
            <>
              <span className="hidden max-w-28 truncate text-xs font-medium sm:inline">
                {firstName ?? "Account"}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={signOut}
                disabled={signingOut}
                aria-label="Sign out"
              >
                <LogOut />
                <span className="hidden sm:inline">Sign out</span>
              </Button>
            </>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => beginGoogleSignIn("/")}
              aria-label="Sign in"
            >
              <LogIn />
              <span className="hidden sm:inline">Sign in</span>
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
