import { query, queryOne } from '../../../lib/db';

interface TokenRow {
  id: string;
  user_id: string;
  name: string;
  token_prefix: string;
  token_hash: string;
  scopes: string[] | null;
  expires_at: Date | string | null;
  revoked_at: Date | string | null;
  last_used_at: Date | string | null;
  created_by_user_id: string | null;
  created_at: Date | string;
}

export interface UserTokenRecord {
  id: string;
  userId: string;
  name: string;
  tokenPrefix: string;
  scopes: string[];
  expiresAt: string | null;
  revokedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

const COLUMNS = `id, user_id, name, token_prefix, scopes, expires_at, revoked_at, last_used_at,
  created_by_user_id, created_at`;

const iso = (value: Date | string | null): string | null =>
  value === null ? null : new Date(value).toISOString();

function toRecord(row: TokenRow): UserTokenRecord {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    tokenPrefix: row.token_prefix,
    scopes: row.scopes ?? [],
    expiresAt: iso(row.expires_at),
    revokedAt: iso(row.revoked_at),
    lastUsedAt: iso(row.last_used_at),
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export interface AuthenticatedToken {
  id: string;
  userId: string;
  scopes: string[];
}

export class UserTokenRepository {
  async create(input: {
    userId: string;
    name: string;
    tokenPrefix: string;
    tokenHash: string;
    scopes: string[];
    expiresAt: Date | null;
    createdByUserId: string;
  }): Promise<UserTokenRecord> {
    const row = await queryOne<TokenRow>(
      `insert into public.agent_user_tokens
         (user_id, name, token_prefix, token_hash, scopes, expires_at, created_by_user_id)
       values ($1,$2,$3,$4,$5,$6,$7)
       returning ${COLUMNS}`,
      [
        input.userId,
        input.name,
        input.tokenPrefix,
        input.tokenHash,
        input.scopes,
        input.expiresAt,
        input.createdByUserId,
      ],
      'Could not create the agent token.',
    );
    if (!row) throw new Error('Agent token was not created.');
    return toRecord(row);
  }

  /**
   * Lookup used on every request. Revoked and expired tokens resolve to null,
   * so token death is immediate rather than cached.
   */
  async findByHash(tokenHash: string): Promise<AuthenticatedToken | null> {
    const row = await queryOne<TokenRow>(
      `select ${COLUMNS} from public.agent_user_tokens
       where token_hash = $1
         and revoked_at is null
         and (expires_at is null or expires_at > now())`,
      [tokenHash],
      'Could not verify the agent token.',
    );
    return row ? { id: row.id, userId: row.user_id, scopes: row.scopes ?? [] } : null;
  }

  async findById(id: string): Promise<UserTokenRecord | null> {
    const row = await queryOne<TokenRow>(
      `select ${COLUMNS} from public.agent_user_tokens where id = $1`,
      [id],
      'Could not load the agent token.',
    );
    return row ? toRecord(row) : null;
  }

  async list(userId?: string): Promise<UserTokenRecord[]> {
    const rows = userId
      ? await query<TokenRow>(
          `select ${COLUMNS} from public.agent_user_tokens
           where user_id = $1 order by created_at desc limit 200`,
          [userId],
          'Could not list agent tokens.',
        )
      : await query<TokenRow>(
          `select ${COLUMNS} from public.agent_user_tokens order by created_at desc limit 500`,
          [],
          'Could not list agent tokens.',
        );
    return rows.map(toRecord);
  }

  async revoke(id: string): Promise<boolean> {
    const row = await queryOne<{ id: string }>(
      `update public.agent_user_tokens
       set revoked_at = coalesce(revoked_at, now())
       where id = $1
       returning id`,
      [id],
      'Could not revoke the agent token.',
    );
    return Boolean(row);
  }

  /** Throttled by the caller: this is a best-effort "last seen" marker. */
  async touch(id: string, ip: string | null): Promise<void> {
    await query(
      `update public.agent_user_tokens
       set last_used_at = now(), last_used_ip = coalesce($2, last_used_ip)
       where id = $1`,
      [id, ip],
      'Could not record token usage.',
    );
  }
}
