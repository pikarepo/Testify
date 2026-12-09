import type { SecuritySettings } from 'app-shared';
import { http, type HttpRequestOptions } from '../../lib';

export class SettingsService {
  get(options?: HttpRequestOptions): Promise<SecuritySettings> {
    return http.get<SecuritySettings>('/admin/settings', options);
  }

  update(settings: SecuritySettings): Promise<SecuritySettings> {
    return http.patch<SecuritySettings>('/admin/settings', settings);
  }
}

export const settingsService = new SettingsService();
