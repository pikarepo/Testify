'use client';

import {
  beginGoogleSignIn,
  useJoinEnrollmentCode,
  useLogout,
  useVerifyEnrollmentCode,
} from 'app-frontend';
import { KeyRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Brand } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { guestClassFromAccess, saveGuestClass, useStudentAccess } from '@/lib/student/access';

/**
 * Class access gate for both modes.
 *
 * - Guests verify an administrator-issued enrollment code; the class is kept
 *   in this browser and re-verified by the backend on every class request.
 * - Signed-in students without a class use the same code; the server binds the
 *   class to their profile, then normal account enrollment takes over.
 */
export function ClassGate() {
  const access = useStudentAccess();
  const logout = useLogout();
  const verify = useVerifyEnrollmentCode();
  const join = useJoinEnrollmentCode();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const dialogRef = useRef<HTMLDivElement>(null);

  const visible = access.loading ? false : access.needsClass;
  const guest = access.isGuest;
  const pending = guest ? verify.isPending : join.isPending;

  useEffect(() => {
    if (!visible || guest) return;
    const saved = access.guestClass?.enrollmentCode;
    if (saved) setCode((current) => current || saved);
  }, [visible, guest, access.guestClass?.enrollmentCode]);

  useEffect(() => {
    if (!visible) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [visible]);

  if (!visible) return null;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!code.trim() || pending) return;
    setError('');
    const entered = code;
    const action = guest ? verify : join;
    action.mutate(entered, {
      onSuccess: (verified) => {
        if (guest) saveGuestClass(guestClassFromAccess(verified, entered));
        setCode('');
      },
      onError: (cause) => {
        setError(
          cause instanceof Error ? cause.message : 'That enrollment code could not be verified.',
        );
      },
    });
  }

  return (
    <div className="fixed inset-0 z-[80] overflow-y-auto overscroll-contain bg-background p-safe">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Enter your class enrollment code"
        tabIndex={-1}
        className="mx-auto flex min-h-full w-full max-w-sm items-center justify-center py-8 focus:outline-none"
      >
        <div className="w-full rounded-xl border border-border bg-card p-6 text-center shadow-card">
          <Brand className="mx-auto text-xl" />
          <span className="mx-auto mt-4 grid size-10 place-items-center rounded-xl bg-primary-soft text-primary">
            <KeyRound className="size-5" aria-hidden />
          </span>

          <h1 className="t-page mt-3">{guest ? 'Choose your class' : 'Join your class'}</h1>
          <p className="t-body mt-1.5 text-pretty text-muted-foreground">
            {guest
              ? 'Enter the class enrollment code from your instructor. No account is needed — you can keep studying as a guest on this device.'
              : 'Enter the class enrollment code from your instructor. We will link this class to your account so your subjects, assignments and progress are set up automatically.'}
          </p>
          <form onSubmit={submit} className="mt-4 space-y-2 text-start">
            <label htmlFor="enrollment-code" className="t-label">
              Class enrollment code
            </label>
            <Input
              id="enrollment-code"
              value={code}
              onChange={(event) => {
                setCode(event.target.value.toUpperCase());
                setError('');
              }}
              placeholder="GQ-XXXX-XXXX"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'enrollment-error' : undefined}
              className="text-center font-mono tracking-widest"
              disabled={pending}
            />
            {error && (
              <p
                id="enrollment-error"
                role="alert"
                className="t-meta rounded-lg bg-destructive-soft px-2.5 py-1.5 text-destructive"
              >
                {error}
              </p>
            )}
            <Button
              type="submit"
              className="h-10 min-h-10 w-full rounded-lg text-fluid-2xs"
              disabled={pending || code.trim().length < 4}
            >
              {pending
                ? guest
                  ? 'Checking…'
                  : 'Joining…'
                : guest
                  ? 'Continue to my class'
                  : 'Join this class'}
            </Button>
          </form>

          {guest ? (
            <div className="mt-4 border-t border-border pt-3">
              <p className="t-meta text-muted-foreground">
                Want your reports saved across devices?
              </p>
              <Button
                variant="outline"
                className="mt-2 h-9 min-h-9 w-full rounded-lg text-fluid-2xs"
                onClick={() => beginGoogleSignIn('/')}
              >
                Sign in with Google (optional)
              </Button>
            </div>
          ) : (
            <Button
              variant="ghost"
              className="mt-3 h-8 min-h-8 w-full rounded-lg text-fluid-2xs"
              onClick={() => logout.mutate()}
              disabled={logout.isPending}
            >
              Sign out
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
