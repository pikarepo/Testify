'use client';

import { beginGoogleSignIn, useLogout, useMe } from 'app-frontend/auth';
import {
  BookOpen,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  FolderOpen,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  LibraryBig,
  LockKeyhole,
  LogOut,
  type LucideIcon,
  Menu,
  School,
  Settings2,
  ShieldCheck,
  Sparkles,
  Upload,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { FullscreenToggle } from '@/components/fullscreen-toggle';
import { ThemeToggle } from '@/components/theme-toggle';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useSignedIn } from '@/lib/use-auth-view';
import { cn } from '@/lib/utils';

interface AdminNavItem {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
}

interface AdminNavSection {
  label: string;
  items: AdminNavItem[];
}

/**
 * One route per job, grouped by how often an instructor needs it. The old
 * single-page console kept twelve unrelated tools behind two levels of tabs.
 */
const navigation: AdminNavSection[] = [
  {
    label: 'Overview',
    items: [
      {
        href: '/admin',
        label: 'Dashboard',
        description: 'Class health, accuracy and the review backlog.',
        icon: LayoutDashboard,
      },
      {
        href: '/admin/students',
        label: 'Students',
        description: 'Find a student, open a report and review progress.',
        icon: Users,
      },
      {
        href: '/admin/attempts',
        label: 'Attempts & grading',
        description: 'Inspect submissions, grade written answers, extend or void.',
        icon: ClipboardList,
      },
    ],
  },
  {
    label: 'Teaching',
    items: [
      {
        href: '/admin/classes',
        label: 'Classes',
        description: 'Semesters, sections, subject assignment and student moves.',
        icon: School,
      },
      {
        href: '/admin/enrollment',
        label: 'Enrollment codes',
        description: 'Create, share and revoke class access codes.',
        icon: KeyRound,
      },
      {
        href: '/admin/catalog',
        label: 'Subjects & chapters',
        description: 'Organise the subject, chapter and topic tree.',
        icon: LibraryBig,
      },
      {
        href: '/admin/midterms',
        label: 'Midterms',
        description: 'Exam periods and the scope each period covers.',
        icon: CalendarDays,
      },
      {
        href: '/admin/questions',
        label: 'Question bank',
        description: 'Write questions, set answers and attach media.',
        icon: BookOpen,
      },
      {
        href: '/admin/content',
        label: 'Study content',
        description: 'PDFs, images, archives, links and notes per chapter.',
        icon: FolderOpen,
      },
      {
        href: '/admin/assignments',
        label: 'Assignments',
        description: 'File assignments with a teacher file and a due time.',
        icon: GraduationCap,
      },
      {
        href: '/admin/quizzes',
        label: 'Quizzes',
        description: 'Timed quizzes, question mix and attempts per student.',
        icon: ShieldCheck,
      },
    ],
  },
  {
    label: 'Workspace',
    items: [
      {
        href: '/admin/users',
        label: 'Users & roles',
        description: 'Roles, blocked accounts and instructor access.',
        icon: UserCog,
      },
      {
        href: '/admin/import',
        label: 'Bulk import',
        description: 'Import a validated catalog payload in one step.',
        icon: Upload,
      },
      {
        href: '/admin/agents',
        label: 'AI generation',
        description: 'Agent jobs, review queue and API tokens.',
        icon: Sparkles,
      },
      {
        href: '/admin/settings',
        label: 'Settings',
        description: 'Attempt policy, timing, domains and rate limits.',
        icon: Settings2,
      },
    ],
  },
];

const allItems = navigation.flatMap((section) => section.items);

function isActive(pathname: string, href: string) {
  if (href === '/admin') return pathname === '/admin';
  return pathname === href || pathname.startsWith(`${href}/`);
}

function AdminNavigation({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
    <nav aria-label="Admin sections" className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto">
      {navigation.map((section) => (
        <div key={section.label} className="space-y-1">
          <p className="px-3 pb-1 text-[0.6875rem] font-semibold uppercase tracking-wider text-muted-foreground">
            {section.label}
          </p>
          {section.items.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                title={item.description}
                className={cn(
                  'flex min-h-11 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors lg:min-h-9',
                  active
                    ? 'bg-primary-soft text-primary'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                <item.icon className="size-4 shrink-0" aria-hidden />
                <span className="min-w-0 truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

function AuthCard({
  tone,
  title,
  body,
  children,
}: {
  tone: 'primary' | 'destructive';
  title: string;
  body: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="grid min-h-[70vh] place-items-center px-4 py-10">
      <Card className="mx-auto w-full max-w-xl">
        <CardContent className="flex flex-col items-center gap-5 py-12 text-center">
          <span
            className={cn(
              'grid size-14 place-items-center rounded-xl',
              tone === 'primary'
                ? 'bg-primary-soft text-primary'
                : 'bg-destructive-soft text-destructive',
            )}
          >
            <LockKeyhole className="size-7" />
          </span>
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            <div className="text-sm text-muted-foreground">{body}</div>
          </div>
          {children}
        </CardContent>
      </Card>
    </div>
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const signedIn = useSignedIn();
  const { data: profile, isLoading } = useMe();
  const logout = useLogout();
  const [open, setOpen] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const menuButton = menuButtonRef.current;
    document.body.style.overflow = 'hidden';
    drawerRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
      (menuButton ?? previouslyFocused)?.focus();
    };
  }, [open]);

  if (!signedIn) {
    return (
      <AuthCard
        tone="primary"
        title="Instructor access only"
        body={<p>Sign in with an instructor account to open this workspace.</p>}
      >
        <Button size="lg" onClick={() => beginGoogleSignIn('/admin')}>
          Sign in as instructor
        </Button>
      </AuthCard>
    );
  }

  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-[92rem] space-y-4 px-4 py-8 sm:px-6 lg:px-8">
        <Skeleton className="h-12 w-64" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  if (profile?.role !== 'admin') {
    return (
      <AuthCard
        tone="destructive"
        title="Access denied"
        body={<p>Your account does not have instructor privileges.</p>}
      >
        <Badge variant="muted">Signed in as {profile?.email}</Badge>
      </AuthCard>
    );
  }

  const activeItem = allItems.find((item) => isActive(pathname, item.href));
  const fullName = profile.fullName?.trim() || profile.email;
  const initials =
    fullName
      .split(/\s+/)
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || '?';

  const accountBlock = (
    <div className="space-y-2 border-t border-border px-1 pt-3">
      <div className="flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
          {initials}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{fullName}</p>
          <p className="truncate text-xs text-muted-foreground">{profile.email}</p>
        </div>
      </div>
      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          onClick={() => logout.mutate()}
          disabled={logout.isPending}
          className="min-h-9 flex-1 justify-start px-2 text-xs text-muted-foreground"
        >
          <LogOut aria-hidden />
          Sign out
        </Button>
        <ThemeToggle />
      </div>
      <Link
        href="/dashboard"
        className="flex min-h-9 items-center gap-2 rounded-lg px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <ChevronRight className="size-3.5" aria-hidden />
        Student workspace
      </Link>
    </div>
  );

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <a
        href="#admin-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-lg focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:shadow-lg"
      >
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-[17rem] flex-col border-e border-border bg-surface lg:flex">
        <div className="flex items-center gap-2 px-5 pb-3 pt-5">
          <span className="grid size-9 place-items-center rounded-xl bg-primary-soft text-primary">
            <ShieldCheck className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">Instructor workspace</p>
            <p className="truncate text-xs text-muted-foreground">Admin console</p>
          </div>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-4 px-3 pb-4">
          <AdminNavigation pathname={pathname} />
          {accountBlock}
        </div>
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-col lg:ps-[17rem]">
        {/* Desktop context bar */}
        <header className="sticky top-0 z-20 hidden h-14 items-center justify-between border-b border-border bg-surface/85 px-6 backdrop-blur-md lg:flex">
          <div className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
            <ShieldCheck className="size-4" aria-hidden />
            <span>Admin</span>
            <ChevronRight className="size-3.5" aria-hidden />
            <span className="truncate font-medium text-foreground">
              {activeItem?.label ?? 'Workspace'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden max-w-xs truncate text-xs text-muted-foreground xl:block">
              {activeItem?.description}
            </span>
            <FullscreenToggle />
          </div>
        </header>

        {/* Mobile top bar */}
        <header className="sticky top-0 z-30 border-b border-border bg-surface/90 pt-safe-top backdrop-blur-md lg:hidden">
          <div className="flex h-14 items-center gap-2 px-4 sm:h-16 sm:px-6">
            <button
              ref={menuButtonRef}
              type="button"
              aria-label="Open admin navigation"
              aria-expanded={open}
              onClick={() => setOpen(true)}
              className="grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Menu className="size-5" />
            </button>
            <span className="grid size-8 place-items-center rounded-lg bg-primary-soft text-primary">
              <ShieldCheck className="size-4" aria-hidden />
            </span>
            <span className="min-w-0 flex-1 truncate text-sm font-medium">
              {activeItem?.label ?? 'Admin'}
            </span>
            <FullscreenToggle />
            <ThemeToggle />
          </div>
        </header>

        <main id="admin-content" className="min-w-0 flex-1">
          <div className="mx-auto w-full max-w-[92rem] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            {children}
          </div>
        </main>
      </div>

      {/* Mobile drawer */}
      {open ? (
        <button
          type="button"
          aria-label="Close admin navigation"
          tabIndex={-1}
          className="fixed inset-0 z-40 bg-foreground/40 lg:hidden"
          onClick={() => setOpen(false)}
        />
      ) : null}
      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-label="Admin navigation"
        aria-hidden={!open}
        inert={!open}
        tabIndex={-1}
        className={cn(
          'fixed inset-y-0 start-0 z-50 flex w-[min(19rem,86vw)] flex-col gap-4 border-b border-e border-border bg-surface px-3 py-4 pt-safe-top pb-safe-bottom transition-transform duration-200 ease-out focus:outline-none lg:hidden',
          open ? 'translate-x-0' : '-translate-x-full rtl:translate-x-full',
        )}
      >
        <div className="flex items-center justify-between px-2">
          <div className="flex items-center gap-2">
            <span className="grid size-9 place-items-center rounded-xl bg-primary-soft text-primary">
              <ShieldCheck className="size-5" aria-hidden />
            </span>
            <div>
              <p className="text-sm font-semibold">Instructor workspace</p>
              <p className="text-xs text-muted-foreground">Admin console</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close admin navigation"
            onClick={() => setOpen(false)}
            className="grid size-9 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>
        <AdminNavigation pathname={pathname} onNavigate={() => setOpen(false)} />
        {accountBlock}
      </div>
    </div>
  );
}
