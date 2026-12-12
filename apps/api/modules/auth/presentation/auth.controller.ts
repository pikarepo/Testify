import { NotFoundError, ServiceUnavailableError, UnauthorizedError } from 'app-domain';
import {
  BlockUserDTOSchema,
  SetRoleDTOSchema,
  StudentIdParamSchema,
  UpdateUserDTOSchema,
} from 'app-shared';
import type { Context } from 'hono';
import { z } from 'zod';
import { BaseController } from '../../../core/controller/base.controller';
import { env, isGoogleConfigured } from '../../../lib/env';
import type { AuthAppService } from '../application/auth.app.service';
import type { BlocklistAppService } from '../application/blocklist.app.service';
import { auth, authPort } from '../infrastructure/better-auth.provider';
import { consumeMobileHandoffCode } from '../infrastructure/mobile-handoff';

const GOOGLE_RETURN_PATHS = new Set(['/', '/admin']);

export class AuthController extends BaseController<AuthAppService> {
  constructor(
    service: AuthAppService,
    private readonly blocklist: BlocklistAppService,
  ) {
    super(service);
  }

  /** Starts Better Auth's Google flow; the state cookie is set on the redirect. */
  google = async (c: Context) => {
    if (!isGoogleConfigured()) {
      throw new ServiceUnavailableError(
        'Google sign-in is not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, BETTER_AUTH_SECRET and BETTER_AUTH_URL.',
      );
    }

    const requested = c.req.query('next') ?? '/';
    const next = GOOGLE_RETURN_PATHS.has(requested) ? requested : '/';
    // Native apps pass an explicit deep-link callback (e.g. goquiz://auth/callback).
    // It must match a trusted origin/scheme so we never redirect to an arbitrary URL.
    const requestedCallback = c.req.query('callbackURL')?.trim();
    const isAllowedNative =
      Boolean(requestedCallback) &&
      (/^goquiz:\/\/[^\s]+$/.test(requestedCallback!) ||
        (env.nodeEnv !== 'production' && /^exp:\/\/[^\s]+$/.test(requestedCallback!)));
    const allowedNativeCallback = isAllowedNative ? requestedCallback! : null;
    const origin = (env.betterAuthUrl || new URL(c.req.url).origin).replace(/\/$/, '');
    const callbackURL = allowedNativeCallback ?? `${origin}${next}?auth=google`;
    const errorCallbackURL = allowedNativeCallback
      ? `${allowedNativeCallback}${allowedNativeCallback.includes('?') ? '&' : '?'}auth=error`
      : `${origin}${next}?auth=error`;

    const signInUrl = new URL('/api/auth/sign-in/social', c.req.url);

    // Server-to-server handoff into Better Auth. Do NOT forward the browser's
    // headers: the system browser tab that opened this GET (e.g. Chrome
    // Custom Tab on native) often carries a stale session cookie but no
    // `Origin`/`Referer` (or an opaque `Origin: null`). Better Auth's CSRF
    // middleware runs its origin check whenever a Cookie header is present
    // and rejects that with "Missing or null Origin". We already validated
    // the request above (rate-limited route, `goquiz://` callback allowlist),
    // so synthesize a clean request carrying our own trusted origin, which
    // is in `trustedOrigins`, and drop every browser header including
    // cookies.
    const headers = new Headers({
      'content-type': 'application/json',
      origin: origin,
    });
    const request = new Request(signInUrl.toString(), {
      method: 'POST',
      headers,
      body: JSON.stringify({ provider: 'google', callbackURL, errorCallbackURL }),
    });
    const response = await auth.handler(request);
    if (!response.ok) return response;

    const payload = (await response.json()) as { url?: string };
    if (!payload.url) {
      throw new ServiceUnavailableError('Google sign-in did not return an authorization URL.');
    }
    const redirectHeaders = new Headers(response.headers);
    redirectHeaders.set('location', payload.url);
    return new Response(null, { status: 302, headers: redirectHeaders });
  };

  /** Exchanges a one-time native handoff code for a profile + session token. */
  mobileExchange = async (c: Context) => {
    const body = await this.body(c, z.object({ code: z.string().min(1) }));
    const sessionToken = consumeMobileHandoffCode(body.code);
    if (!sessionToken) {
      throw new UnauthorizedError('Sign-in link is invalid or expired. Please try again.');
    }
    const session = await authPort.getSessionByToken?.(sessionToken);
    if (!session) {
      throw new UnauthorizedError('Sign-in session could not be verified. Please try again.');
    }
    const profile = await this.service.ensureProfile(session.userId, session.email);
    if (!profile) {
      throw new UnauthorizedError('User profile not found.');
    }
    return this.ok(c, { profile, sessionToken });
  };

  logout = async (c: Context) => {
    const signOutUrl = new URL('/api/auth/sign-out', c.req.url);
    const response = await auth.handler(
      new Request(signOutUrl.toString(), { method: 'POST', headers: c.req.raw.headers }),
    );
    // Preserve Better Auth's cookie-clearing headers while keeping the API's
    // existing 204 response for the SDK.
    return new Response(null, { status: 204, headers: response.headers });
  };

  me = (c: Context) => {
    return this.ok(c, this.service.getMe(c.get('profile')));
  };

  listUsers = async (c: Context) => this.ok(c, await this.service.listUsers());

  updateUser = async (c: Context) => {
    const targetId = this.param(c, 'id', StudentIdParamSchema);
    const patch = await this.body(c, UpdateUserDTOSchema);
    return this.ok(c, await this.service.updateProfile(c.get('profile').id, targetId, patch));
  };

  setRole = async (c: Context) => {
    const targetId = this.param(c, 'id', StudentIdParamSchema);
    const { role } = await this.body(c, SetRoleDTOSchema);
    return this.ok(c, await this.service.setRole(c.get('profile').id, targetId, role));
  };

  deleteUser = async (c: Context) => {
    const targetId = this.param(c, 'id', StudentIdParamSchema);
    await this.service.deleteUser(c.get('profile').id, targetId);
    return this.ok(c, { deleted: true });
  };

  listBlocked = (c: Context) => this.ok(c, this.blocklist.list());

  setBlocked = async (c: Context) => {
    const targetId = this.param(c, 'id', StudentIdParamSchema);
    const { blocked, reason } = await this.body(c, BlockUserDTOSchema);
    const target = await this.service.getProfile(targetId);
    if (!target) throw new NotFoundError('User profile not found.');
    this.blocklist.assertBlockable(target.email);
    return this.ok(c, await this.blocklist.set(c.get('profile').id, targetId, blocked, reason));
  };
}
