import type { Session, SessionRole } from './dataset.ts';
import { fixtures, sessionsFor } from './dataset.ts';

/**
 * Better Auth has no email/password provider in this app (Google OAuth only),
 * so k6 cannot sign in by itself. `scripts/provision.ts` mints real cookie
 * sessions through Better Auth's test-utils plugin and writes them to
 * `data/local.json`; these helpers just pick one.
 */
export function sessionFor(role: SessionRole): Session {
  const sessions = sessionsFor(role);
  if (sessions.length === 0) {
    throw new Error(
      `No "${role}" sessions in the dataset. Run: bun run load:provision ` +
        '(requires NODE_ENV=test and DATABASE_URL for the target database).',
    );
  }

  // Deterministic spread: different VUs and iterations get different accounts
  // so per-user quotas (submit, attempt count) are not hit by a single user.
  const index = ((__VU - 1) * 1009 + __ITER) % sessions.length;
  return sessions[index] as Session;
}

export function hasRole(role: SessionRole): boolean {
  return sessionsFor(role).length > 0;
}

export function guestCode(): string {
  const code = (fixtures().enrollmentCode || '').trim();
  if (!code) {
    throw new Error(
      'No enrollmentCode fixture. Run: bun run load:provision, then retry the guest journey.',
    );
  }
  return code;
}

/** Guest class access is proven per request by a verified enrollment code. */
export function guestHeaders(): Record<string, string> {
  return { 'X-Class-Enrollment-Code': guestCode() };
}
