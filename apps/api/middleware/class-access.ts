import type { ProfileSnapshot } from 'app-domain';
import type { Id } from 'app-shared';
import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../core/http/app-env';
import { AppError, ForbiddenError } from '../errors/app-error';

export const ENROLLMENT_CODE_INVALID_CODE = 'ENROLLMENT_CODE_INVALID';

export const ENROLLMENT_CODE_HEADER = 'X-Class-Enrollment-Code';

/** Class access established by a verified enrollment code, never by an id. */
export interface GuestClassAccess {
  enrollmentCodeId: Id;
  classId: Id;
  semesterId: Id;
}

type GuestClassResolver = (code: string) => Promise<GuestClassAccess | null>;

let resolveGuestClass: GuestClassResolver | null = null;

/** Wired once by the composition root; the middleware stays dependency-free. */
export function configureGuestClassResolver(resolver: GuestClassResolver): void {
  resolveGuestClass = resolver;
}

/**
 * Header only: a query-string code would be copied into access logs, browser
 * history, and any Referer sent from the page, turning a shared class secret
 * into a durable leak. The web client has always sent the header.
 */
export function enrollmentCodeFrom(c: Context<AppEnv>): string | null {
  return c.req.header(ENROLLMENT_CODE_HEADER) || null;
}

/**
 * A guest profile exists only for the lifetime of one request. It scopes
 * catalog reads exactly like a signed-in student's class, but it is never
 * persisted and no write route accepts it (writes are auth/admin-gated).
 */
function guestProfile(access: GuestClassAccess): ProfileSnapshot {
  return {
    id: `guest:${access.classId}`,
    email: '',
    fullName: 'Guest student',
    role: 'student',
    createdAt: new Date(0).toISOString(),
    classId: access.classId,
    semesterId: access.semesterId,
  };
}

/**
 * Class-dependent student content. Signed-in students keep their existing
 * account-based class; guests must present an enrollment code, which is
 * re-validated against the database on every request. A client-supplied class
 * id is never consulted.
 */
export const classAccessMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  const profile = c.get('profile') as ProfileSnapshot | undefined;

  if (profile?.role === 'admin') {
    await next();
    return;
  }

  if (profile) {
    if (!profile.classId) {
      throw new ForbiddenError('Select your class to unlock practice, graded tests and results.');
    }
    await next();
    return;
  }

  const code = enrollmentCodeFrom(c);
  if (!code) {
    throw new ForbiddenError('Verify your class enrollment code to open class content.');
  }
  if (!resolveGuestClass) {
    throw new Error('Guest class resolver is not configured.');
  }

  const access = await resolveGuestClass(code);
  if (!access) {
    throw new AppError(
      'That class enrollment code is not valid, has expired, or has reached its usage limit.',
      403,
      ENROLLMENT_CODE_INVALID_CODE,
    );
  }

  c.set('guestAccess', access);
  c.set('profile', guestProfile(access));
  await next();
});
