'use client';

import { beginGoogleSignIn } from 'app-frontend';
import {
  BookOpen,
  ChartNoAxesCombined,
  FolderDown,
  GraduationCap,
  Layers3,
  LayoutDashboard,
  LibraryBig,
  LogIn,
  LogOut,
  type LucideIcon,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Brand } from '@/components/brand';
import { FullscreenToggle } from '@/components/fullscreen-toggle';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { focusRing } from '@/components/workspace/primitives';
import { useStudentAccess } from '@/lib/student/access';
import { useAuthView } from '@/lib/use-auth-view';
import { cn } from '@/lib/utils';

type NavItem = { href: string; label: string; icon: LucideIcon };
type NavSection = { label: string; items: NavItem[] };

const navigation: NavSection[] = [
  {
    label: 'Overview',
    items: [
      { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { href: '/subjects', label: 'My subjects', icon: LibraryBig },
      { href: '/assignments', label: 'Assignments', icon: GraduationCap },
      { href: '/quizzes', label: 'Quizzes', icon: Target },
      { href: '/progress', label: 'My progress', icon: ChartNoAxesCombined },
    ],
  },
  {
    label: 'Study',
    items: [
      { href: '/practice', label: 'Practice', icon: Target },
      { href: '/test', label: 'Graded test', icon: ShieldCheck },
      { href: '/questions', label: 'Question bank', icon: BookOpen },
      { href: '/topics', label: 'Topics', icon: Layers3 },
      { href: '/content', label: 'Study content', icon: FolderDown },
      { href: '/agent', label: 'AI drafts', icon: Sparkles },
      { href: '/results', label: 'Results', icon: ChartNoAxesCombined },
    ],
  },
];

const accountSection: NavSection = {
  label: 'Account',
  items: [{ href: '/settings', label: 'Settings', icon: Settings }],
};

const adminSection: NavSection = {
  label: 'Admin',
  items: [{ href: '/admin', label: 'Admin console', icon: ShieldCheck }],
};

const COLLAPSE_KEY = 'go-quiz:sidebar-collapsed';

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const { signedIn, profile, signOut, signingOut } = useAuthView();
  const { guestClass } = useStudentAccess();

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === '1');
    } catch {
      // Storage may be blocked; the rail stays expanded.
    }
  }, []);

  function toggleCollapsed() {
    setCollapsed((value) => {
      const next = !value;
      try {
        window.localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0');
      } catch {
        // Preference is still applied for this session.
      }
      return next;
    });
  }

  // Close the mobile drawer on navigation.
  // biome-ignore lint/correctness/useExhaustiveDependencies: pathname is an intentional trigger to close the drawer on route changes.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    const menuButton = menuButtonRef.current;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;

      const focusable = drawerRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    drawerRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      (menuButton ?? previouslyFocused)?.focus();
    };
  }, [open]);

  const isAdmin = profile?.role === 'admin';
  const sections: NavSection[] = isAdmin
    ? [...navigation, accountSection, adminSection]
    : [...navigation, accountSection];
  const allItems = sections.flatMap((section) => section.items);
  const activeItem = allItems.find((item) => isActive(pathname, item.href));

  const fullName = profile?.fullName?.trim() ?? '';
  const initials =
    fullName
      .split(/\s+/)
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || '?';

  const navLink = (item: NavItem, compact: boolean, onNavigate?: () => void) => {
    const active = isActive(pathname, item.href);
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={onNavigate}
        aria-current={active ? 'page' : undefined}
        aria-label={compact ? item.label : undefined}
        title={compact ? item.label : undefined}
        className={cn(
          'flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors lg:min-h-9 4xl:min-h-11 4xl:text-base',
          compact && 'justify-center px-0',
          active
            ? 'bg-primary-soft text-primary'
            : 'text-muted-foreground hover:bg-muted hover:text-foreground',
          focusRing,
        )}
      >
        <item.icon className="size-4 shrink-0 4xl:size-5" aria-hidden />
        {!compact && <span className="min-w-0 truncate">{item.label}</span>}
      </Link>
    );
  };

  const nav = (compact: boolean, onNavigate?: () => void) => (
    <nav
      aria-label="Application navigation"
      className="flex min-h-0 min-w-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain"
    >
      {sections.map((section) => (
        <div key={section.label} className="min-w-0 space-y-1">
          {compact ? (
            <div className="mx-3 mb-1 border-t border-border" aria-hidden />
          ) : (
            <p className="px-3 pb-1 text-fluid-2xs font-semibold uppercase tracking-wider text-muted-foreground">
              {section.label}
            </p>
          )}
          {section.items.map((item) => navLink(item, compact, onNavigate))}
        </div>
      ))}
    </nav>
  );

  const accountBlock = (compact: boolean) => (
    <div className="min-w-0 space-y-2 border-t border-border pt-3">
      <div className={cn('flex min-w-0 items-center gap-2', compact ? 'justify-center' : 'px-1')}>
        <span
          className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-fluid-2xs font-semibold text-primary-foreground"
          title={fullName || 'Guest'}
        >
          {initials}
        </span>
        {!compact && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-fluid-2xs font-medium">{fullName || 'Guest'}</p>
            <p className="truncate text-fluid-2xs text-muted-foreground">
              {profile
                ? isAdmin
                  ? 'Administrator'
                  : 'Student'
                : guestClass
                  ? `${guestClass.className} · Guest`
                  : 'Not signed in'}
            </p>
          </div>
        )}
        {!compact && <ThemeToggle />}
      </div>
      {compact && <ThemeToggle />}
      {signedIn ? (
        <Button
          variant="ghost"
          onClick={signOut}
          disabled={signingOut}
          aria-label="Sign out"
          className={cn(
            'min-h-9 w-full rounded-lg text-fluid-2xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground',
            compact ? 'justify-center px-0' : 'justify-start px-2.5',
          )}
        >
          <LogOut aria-hidden />
          {!compact && 'Sign out'}
        </Button>
      ) : (
        <Button
          className={cn('min-h-9 w-full rounded-lg text-fluid-2xs', compact && 'px-0')}
          aria-label="Sign in"
          onClick={() => beginGoogleSignIn('/')}
        >
          <LogIn aria-hidden />
          {!compact && 'Sign in'}
        </Button>
      )}
    </div>
  );

  return (
    <div
      className={cn(
        'min-h-dvh w-full max-w-full bg-background text-foreground [--sidebar-w:13rem]',
        collapsed ? 'lg:[--sidebar-w:4.25rem]' : '4xl:[--sidebar-w:17rem]',
      )}
    >
      <a
        href="#app-content"
        className={cn(
          'sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-lg focus:bg-card focus:px-4 focus:py-2 focus:text-fluid-sm focus:shadow-lift',
          focusRing,
        )}
      >
        Skip to content
      </a>

      {/* Desktop sidebar — collapsible to an icon rail with the hamburger. */}
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-[var(--sidebar-w)] border-e border-border bg-surface transition-[width] duration-200 ease-out lg:flex lg:flex-col">
        <div
          className={cn(
            'flex items-center gap-2 px-3 py-4',
            collapsed ? 'flex-col' : 'justify-between px-4',
          )}
        >
          {!collapsed && <Brand className="text-xl" />}
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
            className={cn(
              'grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
              focusRing,
            )}
          >
            {collapsed ? (
              <PanelLeftOpen className="size-4" />
            ) : (
              <PanelLeftClose className="size-4" />
            )}
          </button>
        </div>

        <div className={cn('flex min-h-0 flex-1 flex-col gap-4', collapsed ? 'px-2' : 'px-3')}>
          {nav(collapsed)}
          {accountBlock(collapsed)}
        </div>
        <div className="h-4" />
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-col transition-[padding] duration-200 lg:ps-[var(--sidebar-w)]">
        {/* Mobile top bar with the drawer hamburger. */}
        <header className="sticky top-0 z-30 border-b border-border bg-surface pt-safe-top lg:hidden">
          <div className="flex h-14 items-center gap-2 px-4 sm:h-16 sm:px-6">
            <button
              ref={menuButtonRef}
              type="button"
              aria-label="Open navigation"
              aria-expanded={open}
              aria-controls="app-navigation"
              onClick={() => setOpen(true)}
              className={cn(
                'grid size-10 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
                focusRing,
              )}
            >
              <Menu className="size-5" />
            </button>
            <Brand className="text-lg" />
            <span className="mx-1 h-5 w-px bg-border" aria-hidden />
            <span className="min-w-0 flex-1 truncate text-fluid-2xs font-medium text-muted-foreground">
              {activeItem?.label ?? 'Workspace'}
            </span>
            <FullscreenToggle />
            <ThemeToggle />
          </div>
        </header>

        <main id="app-content" className="min-w-0 flex-1">
          {children}
        </main>
      </div>

      {/* Drawer */}
      {open && (
        <button
          type="button"
          aria-label="Close navigation overlay"
          tabIndex={-1}
          className="fixed inset-0 z-40 bg-foreground/40 lg:hidden"
          onClick={() => setOpen(false)}
        />
      )}
      <div
        id="app-navigation"
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-label="Application navigation"
        aria-hidden={!open}
        inert={!open}
        tabIndex={-1}
        className={cn(
          'fixed inset-y-0 start-0 z-50 flex w-[min(19rem,86vw)] flex-col gap-5 overflow-y-auto border-e border-border bg-surface px-3 py-4 pt-safe-top pb-safe-bottom transition-transform duration-200 ease-out focus:outline-none lg:hidden',
          open ? 'translate-x-0' : '-translate-x-full rtl:translate-x-full',
        )}
      >
        <div className="flex items-center justify-between px-1">
          <Brand className="text-xl" />
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setOpen(false)}
            className={cn(
              'grid size-10 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
              focusRing,
            )}
          >
            <X className="size-4" />
          </button>
        </div>
        {nav(false, () => setOpen(false))}
        {accountBlock(false)}
      </div>
    </div>
  );
}
