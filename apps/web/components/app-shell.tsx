"use client";

import { beginGoogleSignIn } from "app-frontend";
import {
  BookOpen,
  ChartNoAxesCombined,
  ChevronRight,
  GraduationCap,
  LayoutDashboard,
  LibraryBig,
  LogIn,
  LogOut,
  Menu,
  Settings2,
  ShieldCheck,
  Target,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAuthView } from "@/lib/use-auth-view";

const navigation = [
  {
    label: "Overview",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/subjects", label: "My subjects", icon: LibraryBig },
      { href: "/assignments", label: "Assignments", icon: GraduationCap },
      { href: "/progress", label: "My progress", icon: ChartNoAxesCombined },
    ],
  },
  {
    label: "Study",
    items: [
      { href: "/practice", label: "Practice", icon: Target },
      { href: "/test", label: "Graded test", icon: ShieldCheck },
      { href: "/questions", label: "Question bank", icon: BookOpen },
      { href: "/topics", label: "Topics", icon: ChevronRight },
      { href: "/results", label: "Results", icon: ChartNoAxesCombined },
    ],
  },
  {
    label: "Account",
    items: [
      { href: "/settings", label: "Settings", icon: Settings2 },
    ],
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [prevPathname, setPrevPathname] = useState(pathname);
  const { signedIn, profile, signOut, signingOut } = useAuthView();

  const needsClass = signedIn && profile?.role === "student" && !profile.classId;
  const locked = !signedIn || needsClass;
  const activeLabel =
    navigation.flatMap((group) => group.items).find((item) => item.href === pathname)?.label ??
    "Workspace";

  if (prevPathname !== pathname) {
    setPrevPathname(pathname);
    setOpen(false);
  }

  const initials =
    profile?.fullName
      ?.trim()
      .split(/\s+/)
      .map((part) => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "?";

  const sidebar = (
    <div className="flex h-full flex-col gap-4 px-3 py-4">
      <div className="flex items-center justify-between px-1">
        <Brand />
        <button
          type="button"
          className="rounded-md p-2 text-muted-foreground hover:bg-muted lg:hidden"
          aria-label="Close navigation"
          onClick={() => setOpen(false)}
        >
          <X className="size-4" />
        </button>
      </div>

      <nav className="flex-1 space-y-6" aria-label="Application navigation">
        {navigation.map((group) => (
          <div key={group.label} className="space-y-1">
            <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {group.label}
            </p>
            {group.items.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors",
                    active
                      ? "bg-primary-soft text-primary"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <item.icon className="size-4" />
                  {item.label}
                </Link>
              );
            })}
          </div>
        ))}
        {profile?.role === "admin" && (
          <div className="space-y-1">
            <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Admin</p>
            <Link
              href="/admin"
              onClick={() => setOpen(false)}
              aria-current={pathname === "/admin" ? "page" : undefined}
              className={cn(
                "flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors",
                pathname === "/admin" ? "bg-primary-soft text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <ShieldCheck className="size-4" />
              Admin console
            </Link>
          </div>
        )}
      </nav>

      <div className="space-y-3 border-t border-border pt-4">
        <div className="flex items-center gap-3 rounded-lg bg-muted px-3 py-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
            {initials}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{profile?.fullName ?? "Guest"}</p>
            <p className="truncate text-xs text-muted-foreground">
              {profile ? `${profile.role} plan` : "Not signed in"}
            </p>
          </div>
        </div>
        {signedIn ? (
          <button
            type="button"
            onClick={signOut}
            disabled={signingOut}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-60"
          >
            <LogOut className="size-4" />
            Sign out
          </button>
        ) : (
          <button
            type="button"
            onClick={() => beginGoogleSignIn("/")}
            className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <LogIn className="size-4" />
            Sign in
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-52 border-r border-border bg-surface lg:block">
        {sidebar}
      </aside>

      {open && (
        <button
          type="button"
          aria-label="Close navigation overlay"
          className="fixed inset-0 z-40 bg-foreground/30 backdrop-blur-sm lg:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 w-64 max-w-[calc(100vw-3rem)] overflow-y-auto border-r border-border bg-surface transition-transform duration-200 lg:hidden",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        {sidebar}
      </aside>

      <div className="lg:pl-52">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-border bg-background/85 px-4 backdrop-blur-xl sm:h-12 sm:px-6">
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="rounded-md p-2 text-muted-foreground hover:bg-muted lg:hidden"
              aria-label="Open navigation"
              onClick={() => setOpen(true)}
            >
              <Menu className="size-5" />
            </button>
            <span className="lg:hidden">
              <Brand compact />
            </span>
            <span className="hidden text-sm font-medium lg:inline">{activeLabel}</span>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
          {locked ? (
            <div className="grid min-h-[55vh] place-items-center py-10">
              <div className="max-w-lg text-center">
                <span className="mx-auto grid size-14 place-items-center rounded-xl bg-primary-soft text-primary">
                  {signedIn ? <GraduationCap className="size-7" /> : <LogIn className="size-7" />}
                </span>
                <h1 className="mt-5 text-2xl font-semibold tracking-tight">
                  {signedIn ? "Class enrollment required" : "Sign in to continue"}
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {signedIn
                    ? "Choose your semester and class to unlock practice, graded tests, the question bank and results."
                    : "All learning features require a go-quiz account and an enrolled class."}
                </p>
                {!signedIn && (
                  <Button className="mt-5" onClick={() => beginGoogleSignIn("/")}>
                    <LogIn /> Sign in with Google
                  </Button>
                )}
              </div>
            </div>
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}
