import type { SecuritySettings } from 'app-shared';
import { getSupabaseAdmin } from '../../../lib/supabase';
import { failOnDbError } from '../../../lib/supabase-errors';

const SETTINGS_KEY = 'security';

/**
 * Thin wrapper around the Supabase settings table. Reads propagate errors so a
 * failed periodic refresh keeps the last-known settings in memory; callers at
 * startup fall back to env defaults.
 */
export class SettingsRepository {
  async read(): Promise<Partial<SecuritySettings> | null> {
    const { data, error } = await getSupabaseAdmin()
      .from('app_settings')
      .select('value')
      .eq('key', SETTINGS_KEY)
      .maybeSingle<{ value: Partial<SecuritySettings> }>();
    failOnDbError(error, 'Could not load security settings.');
    return data?.value ?? null;
  }

  /**
   * Writes must fail loudly: silently swallowing a database error would make an
   * admin believe a security setting was saved when it was not.
   */
  async write(settings: SecuritySettings, updatedBy: string): Promise<void> {
    const { error } = await getSupabaseAdmin()
      .from('app_settings')
      .upsert(
        {
          key: SETTINGS_KEY,
          value: settings,
          updated_by: updatedBy,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' },
      );
    failOnDbError(error, 'Could not save security settings.');
  }
}
