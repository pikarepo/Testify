import { SettingsAppService } from './application/settings.app.service';
import { SettingsRepository } from './infrastructure/settings.repository';
import { SettingsController } from './presentation/settings.controller';

export function createSettingsModule(input: { repository?: SettingsRepository } = {}) {
  const repository = input.repository ?? new SettingsRepository();
  const appService = new SettingsAppService(repository);
  const controller = new SettingsController(appService);

  return { controller, appService, repository };
}
