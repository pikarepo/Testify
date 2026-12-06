import { NotFoundError, ServiceUnavailableError } from 'app-domain';
import {
  BlockUserDTOSchema,
  SetRoleDTOSchema,
  StudentIdParamSchema,
  UpdateUserDTOSchema,
} from 'app-shared';
import type { Context } from 'hono';
import type { AppEnv } from '../../../core/http/app-env';
import { BaseController } from '../../../core/controller/base.controller';
import { env, isGoogleConfigured } from '../../../lib/env';
import type { AuthAppService } from '../application/auth.app.service';
import type { BlocklistAppService } from '../application/blocklist.app.service';
import { auth } from '../infrastructure/better-auth.provider';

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
    const origin = (env.betterAuthUrl || new URL(c.req.url).origin).replace(/\/$/, '');
    const callbackURL = `${origin}${next}?auth=google`;
    const errorCallbackURL = `${origin}${next}?auth=error`;

    const signInUrl = new URL('/api/auth/sign-in/social', c.req.url);
    const headers = new Headers(c.req.raw.headers);
    headers.set('content-type', 'application/json');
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
    return this.ok(
      c,
      await this.blocklist.set(c.get('profile').id, targetId, blocked, reason),
    );
  };
}
