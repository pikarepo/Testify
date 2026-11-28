import type { BlockedUsers } from 'app-shared';
import { getSupabaseAdmin } from '../../../lib/supabase';
import { failOnDbError } from '../../../lib/supabase-errors';

const KEY = 'blocklist';

/** Stores admin-managed blocked user ids in the existing app_settings table. */
export class BlocklistRepository {
  /**
   * Read errors must propagate so a failed refresh keeps the last-known blocklist
   * in memory instead of silently unblocking everyone.
   */
  async read(): Promise<BlockedUsers> {
    const { data, error } = await getSupabaseAdmin()
      .from('app_settings')
      .select('value, updated_at')
      .eq('key', KEY)
      .maybeSingle<{ value: BlockedUsers | null; updated_at: string }>();
    failOnDbError(error, 'Could not load the blocklist.');
    const ids = Array.isArray(data?.value?.userIds) ? data.value.userIds : [];
    return {
      userIds: ids.filter((id): id is string => typeof id === 'string'),
      updatedAt: data?.updated_at,
    };
  }

  /** Blocking is security-sensitive: never report success when persistence failed. */
  async write(value: BlockedUsers, updatedBy: string): Promise<void> {
    const { error } = await getSupabaseAdmin().from('app_settings').upsert(
      {
        key: KEY,
        value,
        updated_by: updatedBy,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' },
    );
    failOnDbError(error, 'Could not save the blocklist.');
  }
}
