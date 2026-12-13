import { randomBytes } from 'node:crypto';
import { ADMIN_ONLY_AGENT_SCOPES, type AgentScope, STUDENT_AGENT_SCOPES } from 'agent-protocol';
import { ForbiddenError, NotFoundError } from '../../../errors/app-error';
import { hashAgentToken } from '../../../middleware/agent-auth';
import type { CreateAgentTokenDTO } from '../application/dto';
import type { Actor } from '../application/types';
import type { AuditRepository } from '../infrastructure/audit.repository';
import type { UserTokenRecord, UserTokenRepository } from '../infrastructure/user-token.repository';

const TOKEN_PREFIX = 'tk_usr_';
const DEFAULT_EXPIRY_DAYS = 90;

export interface IssuedToken {
  /** Plaintext, returned exactly once. Never stored or logged. */
  token: string;
  record: UserTokenRecord;
}

/**
 * Token rules:
 *  - a user may issue tokens for themselves only; only an admin can issue for
 *    someone else (and only with `agent:tokens:manage`, which admins hold);
 *  - a student may only hold the student scopes, whatever the request asks for;
 *  - plaintext is returned once and only the SHA-256 hash is persisted.
 */
export class AgentTokenService {
  constructor(
    private readonly deps: {
      tokens: UserTokenRepository;
      audit: AuditRepository;
    },
  ) {}

  async create(input: CreateAgentTokenDTO, actor: Actor): Promise<IssuedToken> {
    const targetUserId = input.userId ?? actor.userId;
    if (targetUserId !== actor.userId && actor.role !== 'admin') {
      throw new ForbiddenError('You can only create tokens for your own account.');
    }

    const targetRole: 'admin' | 'student' = targetUserId === actor.userId ? actor.role : 'student';
    const scopes = this.resolveScopes(input.scopes, targetRole);

    const token = `${TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`;
    const expiresAt =
      input.expiresInDays === null
        ? null
        : new Date(Date.now() + (input.expiresInDays ?? DEFAULT_EXPIRY_DAYS) * 24 * 60 * 60 * 1000);

    const record = await this.deps.tokens.create({
      userId: targetUserId,
      name: input.name,
      tokenPrefix: token.slice(0, 16),
      tokenHash: hashAgentToken(token),
      scopes,
      expiresAt,
      createdByUserId: actor.userId,
    });

    await this.deps.audit.write({
      actorUserId: actor.userId,
      tokenId: record.id,
      action: 'token.created',
      jobId: null,
      ip: actor.ip ?? null,
      metadata: { targetUserId, scopes, expiresAt: record.expiresAt },
    });

    return { token, record };
  }

  async list(actor: Actor, userId?: string): Promise<UserTokenRecord[]> {
    if (userId && userId !== actor.userId && actor.role !== 'admin') {
      throw new ForbiddenError('You can only list your own tokens.');
    }
    if (actor.role === 'admin') return this.deps.tokens.list(userId);
    return this.deps.tokens.list(actor.userId);
  }

  async revoke(tokenId: string, actor: Actor): Promise<void> {
    const existing = await this.requireOwned(tokenId, actor);
    await this.deps.tokens.revoke(existing.id);
    await this.deps.audit.write({
      actorUserId: actor.userId,
      tokenId: existing.id,
      action: 'token.revoked',
      jobId: null,
      ip: actor.ip ?? null,
      metadata: { targetUserId: existing.userId },
    });
  }

  /** Revoke-and-reissue: old token dies immediately, new plaintext is shown once. */
  async rotate(tokenId: string, actor: Actor, expiresInDays?: number | null): Promise<IssuedToken> {
    const existing = await this.requireOwned(tokenId, actor);
    const issued = await this.create(
      {
        name: existing.name,
        userId: existing.userId,
        scopes: existing.scopes as AgentScope[],
        expiresInDays,
      },
      actor,
    );
    await this.deps.tokens.revoke(existing.id);
    await this.deps.audit.write({
      actorUserId: actor.userId,
      tokenId: existing.id,
      action: 'token.rotated',
      jobId: null,
      ip: actor.ip ?? null,
      metadata: { replacedBy: issued.record.id },
    });
    return issued;
  }

  private async requireOwned(tokenId: string, actor: Actor): Promise<UserTokenRecord> {
    const existing = await this.deps.tokens.findById(tokenId);
    if (!existing) throw new NotFoundError('Agent token not found.');
    if (existing.userId !== actor.userId && actor.role !== 'admin') {
      throw new ForbiddenError('You can only manage your own tokens.');
    }
    return existing;
  }

  private resolveScopes(
    requested: AgentScope[] | undefined,
    targetRole: 'admin' | 'student',
  ): string[] {
    const allowed: readonly AgentScope[] =
      targetRole === 'admin'
        ? [...STUDENT_AGENT_SCOPES, ...ADMIN_ONLY_AGENT_SCOPES]
        : STUDENT_AGENT_SCOPES;

    if (!requested || requested.length === 0) return [...STUDENT_AGENT_SCOPES];

    const unique = [...new Set(requested)];
    for (const scope of unique) {
      if (!allowed.includes(scope)) {
        throw new ForbiddenError(`Scope "${scope}" cannot be granted to a ${targetRole} token.`);
      }
    }
    return unique;
  }
}
