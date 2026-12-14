import {
  configureAuthAdapter,
  configureEnrollmentCodeProvider,
  configureStorageAdapter,
  configureThemeAdapter,
  isLoopbackBaseUrl,
  resolveApiBaseUrl,
} from 'app-frontend';
import { setServerConfigLoader } from '@/features/app-update/app-update-manager';
import { readGuestClass } from '@/lib/guest-class';
import {
  applyServerConfig,
  getEffectiveServerConfig,
  readPersistedServerConfig,
  resolveServerConfigForApiBaseUrl,
} from '@/lib/server-config-storage';
import { createMobileAuthAdapter } from './mobile-auth';
import { mobileStorage } from './mobile-storage';
import { createMobileThemeAdapter } from './mobile-theme';

let registered = false;

/**
 * Swaps the shared frontend package's web adapters for native ones. Must run
 * before any query or request is issued, so it is called from the root layout
 * module body.
 *
 * The API base URL comes only from `EXPO_PUBLIC_API_URL` (set in
 * `apps/mobile/.env` or the Android CI workflow). There is deliberately no
 * hard-coded fallback: a release APK that silently points at a dev machine or
 * at a stale host makes Google sign-in look broken when the server was never
 * reached. The parsing rule lives in `app-frontend`.
 */
export function registerMobileAdapters(): void {
  if (registered) return;
  registered = true;

  const baseUrl = resolveApiBaseUrl(process.env.EXPO_PUBLIC_API_URL);

  if (__DEV__ && isLoopbackBaseUrl(baseUrl)) {
    // A loopback host only works when the device forwards the port
    // (`adb reverse`) or goes through the Next.js proxy. Say it out loud so a
    // failing sign-in points at the config, not at Google.
    console.warn(
      `[api] EXPO_PUBLIC_API_URL points at this device (${baseUrl}). ` +
        'Use the host machine address or `adb reverse` the port.',
    );
  }

  configureStorageAdapter(mobileStorage);

  // Effective server config: the user's saved Settings values win over the
  // baked-in EXPO_PUBLIC_API_URL, so a domain change needs no rebuild. The
  // baked-in value still resolves first (and throws when unset), keeping the
  // "no silent dev fallback" behaviour; storage must be registered before
  // the persisted record can be read.
  const effectiveConfig = resolveServerConfigForApiBaseUrl(baseUrl);
  applyServerConfig(effectiveConfig);

  configureAuthAdapter(createMobileAuthAdapter(mobileStorage));
  setServerConfigLoader(() => getEffectiveServerConfig() ?? readPersistedServerConfig());
  configureThemeAdapter(createMobileThemeAdapter(mobileStorage));

  // Read on every request so joining a class takes effect immediately.
  configureEnrollmentCodeProvider(() => readGuestClass()?.enrollmentCode ?? null);
}
