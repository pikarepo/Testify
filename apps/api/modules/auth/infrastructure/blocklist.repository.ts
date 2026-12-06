import type { BlockedUsers } from 'app-shared';
import { execute, query } from '../../../lib/db';

interface BlockedRow {
  user_id: string;
  updated_at: Date | string;
}

/** Stores admin-managed blocked users in public.blocked_users. */
export class BlocklistRepository {
  /**
   * Read errors must propagate so a failed refresh keeps the last-known blocklist
   * in memory instead of silently unblocking everyone.
   */
  async read(): Promise<BlockedUsers> {
    const rows = await query<BlockedRow>(
      'select user_id, updated_at from public.blocked_users order by updated_at desc',
      [],
      'Could not load the blocklist.',
    );
    return {
      userIds: rows.map((row) => row.user_id),
      updatedAt: rows[0] ? new Date(rows[0].updated_at).toISOString() : undefined,
    };
  }

  /**
   * Apply a single admin decision with one atomic statement. Only the target row
   * is written, so concurrent decisions cannot overwrite each other via a stale
   * full-list snapshot, and unrelated rows keep their original metadata.
   */
  async setOne(
    userId: string,
    blocked: boolean,
    reason: string | undefined,
    updatedBy: string,
  ): Promise<void> {
    if (!blocked) {
      await execute(
        'delete from public.blocked_users where user_id = $1',
        [userId],
        'Could not unblock the user.',
      );
      return;
    }

    await execute(
      `insert into public.blocked_users (user_id, reason, created_by, updated_at)
       values ($1, $2, $3, now())
       on conflict (user_id) do update
         set reason = excluded.reason,
             created_by = excluded.created_by,
             updated_at = excluded.updated_at`,
      [userId, reason ?? null, updatedBy],
      'Could not block the user.',
    );
  }
}
