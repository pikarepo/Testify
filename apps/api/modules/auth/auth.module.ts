import type { IProfileRepository } from 'app-domain';
import { AuthAppService } from './application/auth.app.service';
import { BlocklistAppService } from './application/blocklist.app.service';
import { AuthController } from './presentation/auth.controller';
import { BlocklistRepository } from './infrastructure/blocklist.repository';

export function createAuthModule(input: { profiles: IProfileRepository }) {
  const appService = new AuthAppService(input.profiles);
  const blocklist = new BlocklistAppService(new BlocklistRepository());
  const controller = new AuthController(appService, blocklist);

  return { controller, appService, blocklist };
}
