import type { IAuthProvider, IProfileRepository } from 'app-domain';
import { AuthAppService } from './application/auth.app.service';
import { BlocklistAppService } from './application/blocklist.app.service';
import { AuthController } from './presentation/auth.controller';
import { BlocklistRepository } from './infrastructure/blocklist.repository';
import { SupabaseAuthAdapter } from './infrastructure/supabase-auth.adapter';

export function createAuthModule(input: {
  profiles: IProfileRepository;
  authProvider?: IAuthProvider;
}) {
  const authProvider = input.authProvider ?? new SupabaseAuthAdapter();
  const appService = new AuthAppService(authProvider, input.profiles);
  const blocklist = new BlocklistAppService(new BlocklistRepository());
  const controller = new AuthController(appService, blocklist);

  return { controller, appService, authProvider, blocklist };
}
