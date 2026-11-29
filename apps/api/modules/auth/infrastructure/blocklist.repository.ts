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
    const db = getSupabaseAdmin();

    if (!blocked) {
      const { error } = await db
        .from('blocked_users')
        .delete()
        .eq('user_id', userId);
      failOnDbError(error, 'Could not unblock the user.');
      return;
    }

    const { error } = await db.from('blocked_users').upsert(
      {
        user_id: userId,
        reason: reason ?? null,
        created_by: updatedBy,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    );
    failOnDbError(error, 'Could not block the user.');
  }
}
