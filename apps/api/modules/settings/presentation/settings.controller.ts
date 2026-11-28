import { UpdateSecuritySettingsDTOSchema } from 'app-shared';
import type { Context } from 'hono';
import { BaseController } from '../../../core/controller/base.controller';
import type { SettingsAppService } from '../application/settings.app.service';

export class SettingsController extends BaseController<SettingsAppService> {
  get = async (c: Context) => {
    this.noCache(c);
    return this.ok(c, await this.service.get());
  };

  update = async (c: Context) => {
    const dto = await this.body(c, UpdateSecuritySettingsDTOSchema);
    this.noCache(c);
    return this.ok(c, await this.service.update(dto, c.get('profile').id));
  };
}
