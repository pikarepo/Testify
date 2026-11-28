import type { SecuritySettings } from 'app-shared';
import { http } from '../../lib';

export class SettingsService {
  get(): Promise<SecuritySettings> {
    return http.get<SecuritySettings>('/admin/settings');
  }

  update(settings: SecuritySettings): Promise<SecuritySettings> {
    return http.patch<SecuritySettings>('/admin/settings', settings);
  }
}

export const settingsService = new SettingsService();
