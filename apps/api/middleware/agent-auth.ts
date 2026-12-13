import { createHash } from 'node:crypto';
import type { AgentScope } from 'agent-protocol';
import type { ProfileSnapshot } from 'app-domain';
import type { Id } from 'app-shared';
import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../core/http/app-env';
import { ForbiddenError, UnauthorizedError } from '../errors/app-error';
import { isUserBlocked } from '../lib/blocklist';
import { isEmailDomainAllowed } from '../lib/security-settings';
import { authMiddleware, resolveAuthContext } from './auth';

export interface AgentTokenContext {
  id: Id;
  userId: Id;
  scopes: string[];
}

export type AgentTokenLookup = (tokenHash: string) => Promise<AgentTokenContext | null>;
export type AgentProfileLookup = (userId: Id) => Promise<ProfileSnapshot | null>;

let findTokenByHash: AgentTokenLookup | null = null;
let findProfile: AgentProfileLookup | null = null;

/** Wired once by the composition root so middleware never imports repositories. */
export function configureAgentAuth(deps: {
  findTokenByHash: AgentTokenLookup;
  findProfile: AgentProfileLookup;
}): void {
  findTokenByHash = deps.findTokenByHash;
  findProfile = deps.findProfile;
}

/** Tokens are high-entropy random strings, so a fast hash is the right lookup key. */
export function hashAgentToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

function bearerToken(c: Context<AppEnv>): string | null {
  const header = c.req.header('authorization') ?? c.req.header('Authorization');
  if (!header) return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

/**
 * Agent-layer authentication: Better Auth cookie/bearer session first, then a
 * per-user agent token. Both paths apply the exact same account rules
 * (role, blocklist, email domain) so a token can never outlive a blocked user.
 */
export const agentAuthMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  try {
    await resolveAuthContext(c);
    await next();
    return;
  } catch (error) {
    if (!(error instanceof UnauthorizedError)) throw error;
  }

  const presented = bearerToken(c);
  if (!presented)
    throw new UnauthorizedError('An authenticated session or agent token is required.');
  if (!findTokenByHash || !findProfile) {
    throw new UnauthorizedError('Agent token authentication is not configured.');
  }

  const token = await findTokenByHash(hashAgentToken(presented));
  if (!token) throw new UnauthorizedError('Invalid, expired or revoked agent token.');

  const profile = await findProfile(token.userId);
  if (!profile) throw new UnauthorizedError('User profile not found.');
  if (profile.role !== 'admin' && profile.role !== 'student') {
    throw new ForbiddenError('This account has no valid role.');
  }
  if (isUserBlocked(profile.id)) {
    throw new ForbiddenError(
      'This account has been blocked by your instructor. Please contact them for access.',
    );
  }
  // Admins bypass the domain allowlist so a bad configuration cannot lock the
  // dashboard out; students must use an approved domain, token or cookie alike.
  if (profile.role !== 'admin' && !isEmailDomainAllowed(profile.email)) {
    throw new ForbiddenError(
      'This email domain is not allowed for this test. Ask your instructor to add it.',
    );
  }

  c.set('profile', profile);
  c.set('userId', profile.id);
  c.set('email', profile.email);
  c.set('accessToken', '');
  c.set('agentToken', { id: token.id, userId: token.userId, scopes: token.scopes });
  await next();
});

/**
 * Scope guard. Admin sessions hold every scope implicitly (matching the
 * existing role-gated admin routes); a user token must carry the scope.
 */
export function requireAgentScope(scope: AgentScope) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const profile = c.get('profile');
    if (profile?.role === 'admin') {
      await next();
      return;
    }
    const scopes = c.get('agentToken')?.scopes ?? [];
    if (!scopes.includes(scope)) {
      throw new ForbiddenError(`This token is missing the "${scope}" scope.`);
    }
    await next();
  });
}

export { authMiddleware };
