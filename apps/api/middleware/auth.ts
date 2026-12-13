import type { ProfileSnapshot } from 'app-domain';
import { UnauthorizedError } from 'app-domain';
import type { Id } from 'app-shared';
import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../core/http/app-env';
import { ForbiddenError } from '../errors/app-error';
import { isUserBlocked } from '../lib/blocklist';
import { isEmailDomainAllowed } from '../lib/security-settings';
import { authPort } from '../modules/auth/infrastructure/better-auth.provider';

export type ActorResolver = (input: {
  userId: Id;
  email: string;
}) => Promise<ProfileSnapshot | null>;

let resolveActor: ActorResolver | null = null;

/** Wired once by the application composition root. */
export function configureActorResolver(resolver: ActorResolver): void {
  resolveActor = resolver;
}

/**
 * Resolves the Better Auth cookie session, then applies the same role,
 * blocklist and domain rules everywhere. Shared by the required and optional
 * auth middlewares so the two can never drift apart.
 */
function bearerToken(c: Context<AppEnv>): string | null {
  const header = c.req.header('authorization') || c.req.header('Authorization');
  if (!header) return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();
  return token || null;
}

export async function resolveAuthContext(c: Context<AppEnv>): Promise<ProfileSnapshot> {
  let session = await authPort.getSession(c.req.raw.headers);
  if (!session) {
    const token = bearerToken(c);
    if (token && authPort.getSessionByToken) {
      session = await authPort.getSessionByToken(token);
    }
  }
  if (!session) {
    throw new UnauthorizedError('An authenticated session is required.');
  }

  const { userId, email } = session;
  if (!resolveActor) {
    throw new Error('Actor resolver is not configured.');
  }

  const profile = await resolveActor({ userId, email });
  if (!profile) {
    throw new UnauthorizedError('User profile not found.');
  }
  if (profile.role !== 'admin' && profile.role !== 'student') {
    throw new ForbiddenError('This account has no valid role.');
  }

  if (isUserBlocked(userId)) {
    throw new ForbiddenError(
      'This account has been blocked by your instructor. Please contact them for access.',
    );
  }

  // Students must use an approved email domain. Admins bypass the allowlist so
  // a bad configuration cannot lock the dashboard out.
  if (profile.role !== 'admin' && !isEmailDomainAllowed(email || profile.email)) {
    throw new ForbiddenError(
      'This email domain is not allowed for this test. Ask your instructor to add it.',
    );
  }

  c.set('profile', profile);
  c.set('userId', userId);
  c.set('email', email);
  // Keep the context shape stable. Better Auth's session token is opaque and
  // stays server-side; no bearer token is exposed to the client.
  c.set('accessToken', session.token);
  return profile;
}

export const authMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  await resolveAuthContext(c);
  await next();
});

/**
 * Student routes are public: a valid cookie still establishes the account's
 * scope, but no cookie is not an error. An invalid/expired cookie resolves to
 * no session and falls back to guest access.
 */
export const optionalAuthMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  const hasAuth = Boolean(c.req.header('cookie') || c.req.header('authorization'));
  if (hasAuth) {
    try {
      await resolveAuthContext(c);
    } catch (error) {
      // An invalid/expired session resolves to guest access, as documented.
      // Real authorization failures (blocked/domain/role) must still fail closed.
      if (!(error instanceof UnauthorizedError)) throw error;
    }
  }
  await next();
});
