import { NotFoundError, ServiceUnavailableError } from 'app-domain';
import {
  BlockUserDTOSchema,
  RefreshSessionDTOSchema,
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

const GOOGLE_RETURN_PATHS = new Set(['/', '/admin']);

export class AuthController extends BaseController<AuthAppService> {
  constructor(
    service: AuthAppService,
    private readonly blocklist: BlocklistAppService,
  ) {
    super(service);
  }

  /** Starts Supabase's Google OAuth flow; tokens come back to the app on redirect. */
  google = (c: Context) => {
    if (!isGoogleConfigured()) {
      throw new ServiceUnavailableError(
        'Google sign-in is not configured. Set SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SECRET_KEY.',
      );
    }

    const requested = c.req.query('next') ?? '/';
    const next = GOOGLE_RETURN_PATHS.has(requested) ? requested : '/';
    const appUrl = (env.appUrl || new URL(c.req.url).origin).replace(/\/$/, '');

    const authorize = new URL('/auth/v1/authorize', env.supabaseUrl);
    authorize.searchParams.set('provider', 'google');
    authorize.searchParams.set('redirect_to', `${appUrl}${next}`);
    // This is the publishable/anon key, which is safe in a browser URL. The
    // service-role key must never be used here.
    authorize.searchParams.set('apikey', env.supabaseAnonKey);
    authorize.searchParams.set('scopes', 'email profile');

    return c.redirect(authorize.toString());
  };

  refresh = async (c: Context<AppEnv>) => {
    const { refreshToken } = await this.body(c, RefreshSessionDTOSchema);
    // The blocklist guard already rotated this token and checked the account.
    const session = c.get('refreshedSession') ?? (await this.service.refresh(refreshToken));
    return this.ok(c, { session });
  };

  logout = async (c: Context) => {
    await this.service.signOut(c.get('accessToken'));
    return this.noContent(c);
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
