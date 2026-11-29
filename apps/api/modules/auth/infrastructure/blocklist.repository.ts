import type { BlockedUsers } from 'app-shared';
import { getSupabaseAdmin } from '../../../lib/supabase';
import { failOnDbError } from '../../../lib/supabase-errors';

interface BlockedRow {
  user_id: string;
  updated_at: string;
}

/** Stores admin-managed blocked users in public.blocked_users. */
export class BlocklistRepository {
  /**
   * Read errors must propagate so a failed refresh keeps the last-known blocklist
   * in memory instead of silently unblocking everyone.
   */
  async read(): Promise<BlockedUsers> {
    const { data, error } = await getSupabaseAdmin()
      .from('blocked_users')
      .select('user_id, updated_at')
      .order('updated_at', { ascending: false })
      .returns<BlockedRow[]>();
    failOnDbError(error, 'Could not load the blocklist.');
    const rows = data ?? [];
    return {
      userIds: rows.map((row) => row.user_id),
      updatedAt: rows[0]?.updated_at,
    };
  }

  /** Blocking is security-sensitive: never report success when persistence failed. */
  async write(value: BlockedUsers, updatedBy: string): Promise<void> {
    const ids = [...new Set(value.userIds)];
    const now = new Date().toISOString();
    const db = getSupabaseAdmin();

    if (ids.length === 0) {
      const { error } = await db.from('blocked_users').delete().not('user_id', 'is', 'null');
      failOnDbError(error, 'Could not clear the blocklist.');
      return;
    }

    const { error: upsertError } = await db.from('blocked_users').upsert(
      ids.map((userId) => ({
        user_id: userId,
        created_by: updatedBy,
        updated_at: now,
      })),
      { onConflict: 'user_id' },
    );
    failOnDbError(upsertError, 'Could not save the blocklist.');

    // PostgREST expects the `in` value list as a parenthesised string.
    const { error: pruneError } = await db
      .from('blocked_users')
      .delete()
      .not('user_id', 'in', `(${ids.join(',')})`);
    failOnDbError(pruneError, 'Could not prune the blocklist.');
  }
}
