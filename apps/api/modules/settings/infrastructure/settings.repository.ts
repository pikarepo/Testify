import type { SecuritySettings } from 'app-shared';
import { getSupabaseAdmin } from '../../../lib/supabase';
import { failOnDbError } from '../../../lib/supabase-errors';

interface SecuritySettingsRow {
  allowed_email_domains: string[];
  rate_limit_enabled: boolean;
  rate_limit_window_ms: number;
  rate_limit_max: number;
  rate_limit_ip_max: number;
  rate_limit_overall_max: number;
  rate_limit_auth_max: number;
  rate_limit_submit_max: number;
}

const COLUMNS = [
  'allowed_email_domains',
  'rate_limit_enabled',
  'rate_limit_window_ms',
  'rate_limit_max',
  'rate_limit_ip_max',
  'rate_limit_overall_max',
  'rate_limit_auth_max',
  'rate_limit_submit_max',
].join(', ');

/**
 * Typed singleton row. Reads propagate errors so a failed periodic refresh
 * keeps serving the last-known settings in memory instead of silently
 * reverting to defaults.
 */
export class SettingsRepository {
  async read(): Promise<Partial<SecuritySettings> | null> {
    const { data, error } = await getSupabaseAdmin()
      .from('security_settings')
      .select(COLUMNS)
      .eq('id', true)
      .maybeSingle<SecuritySettingsRow>();
    failOnDbError(error, 'Could not load security settings.');
    if (!data) return null;

    return {
      allowedEmailDomains: data.allowed_email_domains ?? [],
      rateLimit: {
        enabled: data.rate_limit_enabled,
        windowMs: data.rate_limit_window_ms,
        max: data.rate_limit_max,
        ipMax: data.rate_limit_ip_max,
        overallMax: data.rate_limit_overall_max,
        authMax: data.rate_limit_auth_max,
        submitMax: data.rate_limit_submit_max,
      },
    };
  }

  /**
   * Writes must fail loudly: silently swallowing a database error would make an
   * admin believe a security setting was saved when it was not.
   */
  async write(settings: SecuritySettings, updatedBy: string): Promise<void> {
    const { error } = await getSupabaseAdmin()
      .from('security_settings')
      .upsert(
        {
          id: true,
          allowed_email_domains: settings.allowedEmailDomains,
          rate_limit_enabled: settings.rateLimit.enabled,
          rate_limit_window_ms: settings.rateLimit.windowMs,
          rate_limit_max: settings.rateLimit.max,
          rate_limit_ip_max: settings.rateLimit.ipMax,
          rate_limit_overall_max: settings.rateLimit.overallMax,
          rate_limit_auth_max: settings.rateLimit.authMax,
          rate_limit_submit_max: settings.rateLimit.submitMax,
          updated_at: new Date().toISOString(),
          updated_by: updatedBy,
        },
        { onConflict: 'id' },
      );
    failOnDbError(error, 'Could not save security settings.');
  }
}
