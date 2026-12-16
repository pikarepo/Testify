import type { SecuritySettings, updateSecuritySettingsType } from 'app-shared';
import { securitySettingsDto } from 'app-shared';
import { env } from '../../../lib/env';
import {
  defaultSecuritySettings,
  getSecuritySettings,
  normalizeSecuritySettings,
  setSecuritySettings,
} from '../../../lib/security-settings';
import type { SettingsRepository } from '../infrastructure/settings.repository';

export class SettingsAppService {
  constructor(private readonly repository: SettingsRepository) {}

  async get(): Promise<SecuritySettings> {
    return (await this.load()).settings;
  }

  /** Startup/periodic refresh; keeps serving the last-known settings if the DB is unavailable. */
  async refresh(): Promise<SecuritySettings> {
    try {
      return await this.get();
    } catch (error) {
      console.warn(
        `[settings] could not refresh security settings: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return getSecuritySettings();
    }
  }

  async refreshLax(): Promise<SecuritySettings> {
    try {
      return await this.get();
    } catch (error) {
      console.warn(
        `[settings] could not refresh security settings (ignoring): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return getSecuritySettings();
    }
  }

  async update(input: updateSecuritySettingsType, updatedBy: string): Promise<SecuritySettings> {
    // A PATCH only changes the fields it supplies. Merge over the current
    // stored document first so omitted fields (e.g. the allowlist or rate
    // limits) keep their saved values instead of being replaced by defaults.
    // Keep the version read alongside it for the repository's compare-and-set.
    const { settings: current, expectedUpdatedAt } = await this.load();
    const patch = input ?? {};
    const rateLimitPatch = patch.rateLimit ?? {};
    const merged = {
      ...current,
      allowedEmailDomains: patch.allowedEmailDomains ?? current.allowedEmailDomains,
      examSecondsPerQuestion: patch.examSecondsPerQuestion ?? current.examSecondsPerQuestion,
      examMaxAttempts: patch.examMaxAttempts ?? current.examMaxAttempts,
      examPassPercentage: patch.examPassPercentage ?? current.examPassPercentage,
      examLateGraceSeconds: patch.examLateGraceSeconds ?? current.examLateGraceSeconds,
      rateLimit: {
        enabled: rateLimitPatch.enabled ?? current.rateLimit.enabled,
        windowMs: rateLimitPatch.windowMs ?? current.rateLimit.windowMs,
        max: rateLimitPatch.max ?? current.rateLimit.max,
        ipMax: rateLimitPatch.ipMax ?? current.rateLimit.ipMax,
        overallMax: rateLimitPatch.overallMax ?? current.rateLimit.overallMax,
        authMax: rateLimitPatch.authMax ?? current.rateLimit.authMax,
        loginMax: rateLimitPatch.loginMax ?? current.rateLimit.loginMax,
        submitMax: rateLimitPatch.submitMax ?? current.rateLimit.submitMax,
      },
    };

    // Validate/clamp the fully merged document before it reaches the DB or the
    // in-memory cache used by the rate limiter.
    const settings = normalizeSecuritySettings(securitySettingsDto.parse(merged));
    await this.repository.write(settings, updatedBy, expectedUpdatedAt);
    setSecuritySettings(settings);
    return settings;
  }

  /** Loads settings plus the version token used by the repository's CAS write. */
  private async load(): Promise<{
    settings: SecuritySettings;
    expectedUpdatedAt: string | null;
  }> {
    const snapshot = await this.repository.read();
    return {
      settings: this.apply(snapshot?.settings ?? null),
      expectedUpdatedAt: snapshot?.updatedAt ?? null,
    };
  }

  private apply(stored: Partial<SecuritySettings> | null): SecuritySettings {
    // Tests need stable, generous rate limits; never let a stored production
    // row (or a missing one) throttle the integration suite.
    if (env.nodeEnv === 'test') {
      const defaults = defaultSecuritySettings();
      setSecuritySettings(defaults);
      return defaults;
    }

    const defaults = defaultSecuritySettings();
    if (!stored) {
      setSecuritySettings(defaults);
      return defaults;
    }

    // Merge over defaults so a settings row written by an older release still
    // gains new fields instead of failing validation.
    const parsed = securitySettingsDto.parse({
      ...defaults,
      ...stored,
      rateLimit: {
        ...defaults.rateLimit,
        ...(stored.rateLimit ?? {}),
      },
    });
    const settings = normalizeSecuritySettings(parsed);
    setSecuritySettings(settings);
    return settings;
  }
}
