import { ConflictError } from 'app-domain';
import type { SecuritySettings } from 'app-shared';
import { queryOne } from '../../../lib/db';

interface SecuritySettingsRow {
  allowed_email_domains: string[] | null;
  exam_seconds_per_question: number;
  exam_max_attempts: number;
  exam_pass_percentage: number;
  exam_late_grace_seconds: number;
  rate_limit_enabled: boolean;
  rate_limit_window_ms: number;
  rate_limit_max: number;
  rate_limit_ip_max: number;
  rate_limit_overall_max: number;
  rate_limit_auth_max: number;
  rate_limit_login_max: number;
  rate_limit_submit_max: number;
  updated_at: Date | string;
}

/** Stored settings plus the version token used as a compare-and-set guard. */
export interface SecuritySettingsSnapshot {
  settings: Partial<SecuritySettings>;
  updatedAt: string;
}

const CONFLICT_MESSAGE = 'Settings changed while they were being saved. Reload and try again.';

/**
 * Typed singleton row. Reads propagate errors so a failed periodic refresh
 * keeps serving the last-known settings in memory instead of silently
 * reverting to defaults.
 */
export class SettingsRepository {
  async read(): Promise<SecuritySettingsSnapshot | null> {
    const row = await queryOne<SecuritySettingsRow>(
      `select allowed_email_domains, exam_seconds_per_question, exam_max_attempts,
              exam_pass_percentage, exam_late_grace_seconds, rate_limit_enabled,
              rate_limit_window_ms, rate_limit_max, rate_limit_ip_max,
              rate_limit_overall_max, rate_limit_auth_max, rate_limit_login_max,
              rate_limit_submit_max, updated_at
       from public.security_settings
       where id = true`,
      [],
      'Could not load security settings.',
    );
    if (!row) return null;

    return {
      settings: {
        allowedEmailDomains: row.allowed_email_domains ?? [],
        examSecondsPerQuestion: row.exam_seconds_per_question,
        examMaxAttempts: row.exam_max_attempts,
        examPassPercentage: row.exam_pass_percentage,
        examLateGraceSeconds: row.exam_late_grace_seconds,
        rateLimit: {
          enabled: row.rate_limit_enabled,
          windowMs: row.rate_limit_window_ms,
          max: row.rate_limit_max,
          ipMax: row.rate_limit_ip_max,
          overallMax: row.rate_limit_overall_max,
          authMax: row.rate_limit_auth_max,
          loginMax: row.rate_limit_login_max,
          submitMax: row.rate_limit_submit_max,
        },
      },
      updatedAt: new Date(row.updated_at).toISOString(),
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
    const values = [
      settings.allowedEmailDomains,
      settings.examSecondsPerQuestion,
      settings.examMaxAttempts,
      settings.examPassPercentage,
      settings.examLateGraceSeconds,
      settings.rateLimit.enabled,
      settings.rateLimit.windowMs,
      settings.rateLimit.max,
      settings.rateLimit.ipMax,
      settings.rateLimit.overallMax,
      settings.rateLimit.authMax,
      settings.rateLimit.loginMax,
      settings.rateLimit.submitMax,
      nextUpdatedAt,
      updatedBy,
    ];

    if (expectedUpdatedAt === null) {
      // No row existed at read time. ON CONFLICT makes a concurrent creator
      // surface as the same 409 instead of a raw unique violation.
      const inserted = await queryOne<{ id: boolean }>(
        `insert into public.security_settings (
           id, allowed_email_domains, exam_seconds_per_question, exam_max_attempts,
           exam_pass_percentage, exam_late_grace_seconds, rate_limit_enabled,
           rate_limit_window_ms, rate_limit_max, rate_limit_ip_max,
           rate_limit_overall_max, rate_limit_auth_max, rate_limit_login_max,
           rate_limit_submit_max, updated_at, updated_by
         ) values (true, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         on conflict (id) do nothing
         returning id`,
        values,
        'Could not save security settings.',
      );
      if (!inserted) throw new ConflictError(CONFLICT_MESSAGE);
      return;
    }

    const updated = await queryOne<{ id: boolean }>(
      `update public.security_settings
       set allowed_email_domains = $1,
           exam_seconds_per_question = $2,
           exam_max_attempts = $3,
           exam_pass_percentage = $4,
           exam_late_grace_seconds = $5,
           rate_limit_enabled = $6,
           rate_limit_window_ms = $7,
           rate_limit_max = $8,
           rate_limit_ip_max = $9,
           rate_limit_overall_max = $10,
           rate_limit_auth_max = $11,
           rate_limit_login_max = $12,
           rate_limit_submit_max = $13,
           updated_at = $14,
           updated_by = $15
       where id = true
         and date_trunc('milliseconds', updated_at)
           = date_trunc('milliseconds', $16::timestamptz)
       returning id`,
      [...values, expectedUpdatedAt],
      'Could not save security settings.',
    );
    if (!updated) throw new ConflictError(CONFLICT_MESSAGE);
  }
}
