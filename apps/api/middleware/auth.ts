import { UnauthorizedError, type ProfileSnapshot } from 'app-domain';
import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../core/http/app-env';
import { ForbiddenError } from '../errors/app-error';
import { isUserBlocked } from '../lib/blocklist';
import { getBearerToken } from '../lib/getBearerToken';
import { isEmailDomainAllowed } from '../lib/security-settings';
import { getSupabaseAdmin } from '../lib/supabase';

export type ActorResolver = (input: {
  userId: string;
  email: string;
}) => Promise<ProfileSnapshot | null>;

let resolveActor: ActorResolver | null = null;

/** Wired once by the application composition root. */
export function configureActorResolver(resolver: ActorResolver): void {
  resolveActor = resolver;
}

export const authMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  const token = getBearerToken(c.req.header('Authorization'));
  if (!token) {
    throw new UnauthorizedError('An authentication token is required.');
  }

  const {
    data: { user },
    error,
  } = await getSupabaseAdmin().auth.getUser(token);

  if (error || !user) {
    throw new UnauthorizedError('The provided token is invalid or has expired.');
  }

  const email = user.email ?? '';
  if (!resolveActor) {
    throw new Error('Actor resolver is not configured.');
  }

  const profile = await resolveActor({ userId: user.id, email });
  if (!profile) {
    throw new UnauthorizedError('User profile not found.');
  }
  if (profile.role !== 'admin' && profile.role !== 'student') {
    throw new ForbiddenError('This account has no valid role.');
  }

  if (isUserBlocked(user.id)) {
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
  c.set('userId', user.id);
  c.set('email', email);
  c.set('accessToken', token);

  await next();
});
