import { ForbiddenError } from 'app-domain';
import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../core/http/app-env';
import { isUserBlocked } from '../lib/blocklist';
import { getSupabaseAnon } from '../lib/supabase';
import { toSession } from '../modules/auth/infrastructure/supabase-auth.adapter';

const BLOCKED_MESSAGE =
  'This account has been blocked by your instructor. Please contact them for access.';

/**
 * Blocked accounts must not be able to mint a fresh session through the public
 * refresh endpoint. Auth-bearing routes are already checked by `authMiddleware`;
 * refresh has no access token, so the refresh token is resolved here instead.
 *
 * Supabase refresh tokens are opaque, so the account can only be identified by
 * rotating the token. The rotated session is placed on the context so the
 * controller does not refresh the same token a second time.
 */
export const refreshBlocklistMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  const path = c.req.path;
  const isRefresh =
    c.req.method === 'POST' &&
    (path.endsWith('/auth/refresh') || path === '/refresh' || path.endsWith('/refresh'));
  if (!isRefresh) {
    await next();
    return;
  }

  let body: unknown = null;
  try {
    body = await c.req.raw.clone().json();
  } catch {
    body = null;
  }

  const candidate =
    typeof body === 'object' && body !== null && 'refreshToken' in body
      ? (body as { refreshToken?: unknown }).refreshToken
      : null;
  const refreshToken = typeof candidate === 'string' ? candidate : '';
  if (!refreshToken) {
    await next();
    return;
  }

  const supabase = getSupabaseAnon();
  const { data, error } = await supabase.auth.refreshSession({
    refresh_token: refreshToken,
  });

  // Invalid tokens are left to the controller so it can return the usual 401.
  if (!error && data.session) {
    c.set('refreshedSession', toSession(data.session));
    if (isUserBlocked(data.session.user.id)) {
      throw new ForbiddenError(BLOCKED_MESSAGE);
    }
  }

  await next();
});
