'use client';

import { beginGoogleSignIn, useLogout } from 'app-frontend';
import type { LucideIcon } from 'lucide-react';
import { KeyRound, LogIn, LogOut, Monitor, Moon, Settings2, Sun } from 'lucide-react';

import { useTheme } from '@/components/theme-provider';
import { Button } from '@/components/ui/button';
import { clearGuestClass, useStudentAccess } from '@/lib/student/access';
import { cn } from '@/lib/utils';
import { Detail, Panel, WorkspacePage } from './ui';

const themes: ReadonlyArray<{ id: 'light' | 'dark' | 'system'; label: string; icon: LucideIcon }> =
  [
    { id: 'light', label: 'Light', icon: Sun },
    { id: 'dark', label: 'Dark', icon: Moon },
    { id: 'system', label: 'System', icon: Monitor },
  ];

export function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const access = useStudentAccess();
  const profile = access.profile;
  const guestClass = access.guestClass;
  const logout = useLogout();

  return (
    <WorkspacePage
      icon={Settings2}
      title="Settings"
      description="Your account, class access and appearance."
    >
      <div className="grid min-w-0 items-start gap-3.5 lg:grid-cols-2">
        <Panel title="Account" description="Profile and class access.">
          {access.isGuest ? (
            <div className="space-y-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-fluid-2xs font-semibold text-primary-foreground">
                  GS
                </span>
                <div className="min-w-0">
                  <p className="t-body truncate font-semibold">Guest student</p>
                  <p className="t-meta text-muted-foreground">
                    Data stays in this browser — no account, no server records.
                  </p>
                </div>
                <span className="ml-auto shrink-0 rounded-full bg-muted px-2 py-0.5 text-fluid-2xs font-medium text-muted-foreground">
                  Guest
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 border-t border-border/50 pt-3">
                <Detail label="Class">{guestClass?.className ?? 'Not verified'}</Detail>
                <Detail label="Device storage">Browser only</Detail>
              </div>
              {guestClass && (
                <Button
                  variant="outline"
                  onClick={() => clearGuestClass()}
                  className="h-9 min-h-9 w-full text-fluid-2xs"
                >
                  <KeyRound aria-hidden /> Change class
                </Button>
              )}
              <Button
                onClick={() => beginGoogleSignIn('/')}
                className="h-9 min-h-9 w-full text-fluid-2xs"
              >
                <LogIn aria-hidden /> Sign in to sync reports
              </Button>
            </div>
          ) : profile ? (
            <div className="space-y-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-fluid-2xs font-semibold text-primary-foreground">
                  {(profile.fullName || '?')
                    .split(/\s+/)
                    .map((part) => part[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="t-body truncate font-semibold">{profile.fullName || 'Student'}</p>
                  <p className="t-meta truncate text-muted-foreground">{profile.email}</p>
                </div>
                <span className="ml-auto shrink-0 rounded-full bg-primary-soft px-2 py-0.5 text-fluid-2xs font-medium capitalize text-primary">
                  {profile.role}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 border-t border-border/50 pt-3">
                <Detail label="Class">{profile.classId ? 'Enrolled' : 'Not assigned'}</Detail>
                <Detail label="Storage">
                  {profile.role === 'admin' ? 'Server' : 'Server (synced)'}
                </Detail>
              </div>
              <Button
                variant="outline"
                onClick={() => logout.mutate()}
                disabled={logout.isPending}
                className="h-9 min-h-9 w-full text-fluid-2xs"
              >
                <LogOut aria-hidden /> Sign out
              </Button>
            </div>
          ) : (
            <p className="t-body text-muted-foreground">
              Account details are unavailable right now.
            </p>
          )}
        </Panel>

        <Panel title="Appearance" description="Choose how go-quiz looks on this device.">
          <fieldset aria-label="Theme" className="m-0 grid grid-cols-3 gap-2 border-0 p-0">
            {themes.map((item) => {
              const active = theme === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTheme(item.id)}
                  className={cn(
                    'flex min-h-10 min-w-0 flex-col items-center justify-center gap-1 rounded-lg border px-2 py-2 text-fluid-2xs font-medium transition-colors',
                    active
                      ? 'border-primary/30 bg-primary-soft text-primary'
                      : 'border-border bg-surface text-muted-foreground hover:text-foreground',
                  )}
                >
                  <item.icon className="size-4" aria-hidden />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </fieldset>
          <p className="t-meta mt-3 text-muted-foreground">
            The theme is stored on this device and applies immediately.
          </p>
          <div className="mt-3 border-t border-border/50 pt-3">
            <p className="t-body font-medium">Study flow</p>
            <p className="t-meta mt-1 text-pretty text-muted-foreground">
              Use <span className="font-medium text-foreground">Practice</span> for instant feedback
              and <span className="font-medium text-foreground">Graded test</span> for timed
              assessments that save as you go.
            </p>
          </div>
        </Panel>
      </div>

      <Panel title="Workspace shortcuts" description="Everything a student needs, one tap away.">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {[
            { href: '/dashboard', label: 'Dashboard' },
            { href: '/subjects', label: 'Subjects' },
            { href: '/assignments', label: 'Assignments' },
            { href: '/progress', label: 'Progress' },
            { href: '/results', label: 'Results' },
          ].map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="rounded-xl border border-border/60 bg-surface px-3 py-2 text-fluid-2xs font-medium text-muted-foreground transition-[color,background-color,border-color,box-shadow] duration-200 ease-out hover:border-primary/30 hover:bg-primary-soft/60 hover:text-primary"
            >
              {item.label}
            </a>
          ))}
        </div>
      </Panel>
    </WorkspacePage>
  );
}
