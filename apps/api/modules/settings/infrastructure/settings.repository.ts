import { ConflictError } from 'app-domain';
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
  updated_at: string;
}

/** Stored settings plus the version token used as a compare-and-set guard. */
export interface SecuritySettingsSnapshot {
  settings: Partial<SecuritySettings>;
  updatedAt: string;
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
  'updated_at',
].join(', ');

const CONFLICT_MESSAGE =
  'Settings changed while they were being saved. Reload and try again.';

/**
 * Typed singleton row. Reads propagate errors so a failed periodic refresh
 * keeps serving the last-known settings in memory instead of silently
 * reverting to defaults.
 */
export class SettingsRepository {
  async read(): Promise<SecuritySettingsSnapshot | null> {
    const { data, error } = await getSupabaseAdmin()
      .from('security_settings')
      .select(COLUMNS)
      .eq('id', true)
      .maybeSingle<SecuritySettingsRow>();
    failOnDbError(error, 'Could not load security settings.');
    if (!data) return null;

    return {
      settings: {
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
      },
      updatedAt: data.updated_at,
    };
  }

  /**
   * Compare-and-set write: the row is updated only if its `updated_at` still
   * matches the version read by `get()`. A stale retry or a concurrent admin
   * save therefore fails with 409 instead of silently overwriting the other
   * change. The boolean primary key keeps the singleton invariant.
   */
  async write(
    settings: SecuritySettings,
    updatedBy: string,
    expectedUpdatedAt: string | null,
  ): Promise<void> {
    // Always move the version forward so a write in the same millisecond as
    // the previous one cannot accidentally satisfy a stale precondition.
    const previousMs = expectedUpdatedAt ? Date.parse(expectedUpdatedAt) : Number.NaN;
    const nextUpdatedAt = new Date(
      Math.max(Date.now(), Number.isFinite(previousMs) ? previousMs + 1 : 0),
    ).toISOString();
    const values = {
      allowed_email_domains: settings.allowedEmailDomains,
      rate_limit_enabled: settings.rateLimit.enabled,
      rate_limit_window_ms: settings.rateLimit.windowMs,
      rate_limit_max: settings.rateLimit.max,
      rate_limit_ip_max: settings.rateLimit.ipMax,
      rate_limit_overall_max: settings.rateLimit.overallMax,
      rate_limit_auth_max: settings.rateLimit.authMax,
      rate_limit_submit_max: settings.rateLimit.submitMax,
      updated_at: nextUpdatedAt,
      updated_by: updatedBy,
    };

    if (expectedUpdatedAt === null) {
      // No row existed at read time. Insert it, but fail rather than overwrite
      // if another writer created the singleton in the meantime.
      const { error } = await getSupabaseAdmin()
        .from('security_settings')
        .insert({ id: true, ...values })
        .select('id')
        .maybeSingle();
      if (error?.code === '23505') throw new ConflictError(CONFLICT_MESSAGE);
      failOnDbError(error, 'Could not save security settings.');
      return;
    }

    const { data, error } = await getSupabaseAdmin()
      .from('security_settings')
      .update(values)
      .eq('id', true)
      .eq('updated_at', expectedUpdatedAt)
      .select('id')
      .maybeSingle<{ id: boolean }>();

    failOnDbError(error, 'Could not save security settings.');
    if (!data) throw new ConflictError(CONFLICT_MESSAGE);
  }
}
