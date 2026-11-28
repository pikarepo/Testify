import {
  SecuritySettingsSchema,
  type SecuritySettings,
} from 'app-shared';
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
    return this.apply(await this.repository.read());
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

  async update(input: SecuritySettings, updatedBy: string): Promise<SecuritySettings> {
    const settings = normalizeSecuritySettings(input);
    await this.repository.write(settings, updatedBy);
    setSecuritySettings(settings);
    return settings;
  }

  private apply(stored: Partial<SecuritySettings> | null): SecuritySettings {
    const defaults = defaultSecuritySettings();
    if (!stored) {
      setSecuritySettings(defaults);
      return defaults;
    }

    // Merge over defaults so a settings row written by an older release still
    // gains new fields instead of failing validation.
    const parsed = SecuritySettingsSchema.parse({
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
