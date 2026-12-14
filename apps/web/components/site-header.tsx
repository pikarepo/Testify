'use client';

import { beginGoogleSignIn } from 'app-frontend/auth';
import { LayoutDashboard, LogIn, LogOut } from 'lucide-react';
import Link from 'next/link';
import { Brand } from '@/components/brand';
import { FullscreenToggle } from '@/components/fullscreen-toggle';
import { useT } from '@/components/locale-provider';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button, buttonVariants } from '@/components/ui/button';
import { useAuthView } from '@/lib/use-auth-view';

/** Minimal top bar: brand on the left, page title and account on the right. */
export function SiteHeader() {
  const { signedIn, initializing, profile, signOut, signingOut } = useAuthView();
  const firstName = profile?.fullName?.trim().split(/\s+/)[0];
  const t = useT();

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border bg-surface">
      <div className="container-page flex h-14 items-center justify-between gap-2 sm:gap-4">
        <Brand />

        <div className="flex items-center gap-1 sm:gap-2">
          <span className="hidden text-xs font-medium text-muted-foreground sm:inline">
            {t('common.workspace')}
          </span>
          <FullscreenToggle />
          <ThemeToggle />
          <Link
            href="/dashboard"
            aria-label={t('common.dashboard')}
            className={buttonVariants({ variant: 'ghost', size: 'sm' })}
          >
            <LayoutDashboard />
            <span className="hidden sm:inline">{t('common.dashboard')}</span>
          </Link>
          {initializing ? (
            // The session is still being checked. Reserve the space instead of
            // showing a "Sign in" prompt that may be wrong.
            <span className="size-10" aria-hidden />
          ) : signedIn ? (
            <>
              <span className="hidden max-w-28 truncate text-xs font-medium sm:inline">
                {firstName ?? t('common.account')}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={signOut}
                disabled={signingOut}
                aria-label={t('common.signOut')}
              >
                <LogOut />
                <span className="hidden sm:inline">{t('common.signOut')}</span>
              </Button>
            </>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => beginGoogleSignIn('/')}
              aria-label={t('common.signIn')}
            >
              <LogIn />
              <span className="hidden min-[380px]:inline">{t('common.signIn')}</span>
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
