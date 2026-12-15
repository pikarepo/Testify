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
 * The API base URL comes from a saved user value first, then from
 * `EXPO_PUBLIC_API_URL` (set in `apps/mobile/.env` or the Android CI
 * workflow). Registration must never throw: a missing or invalid built-in
 * URL leaves the config null and the root layout shows the server setup
 * screen, where the user can type the correct URL. The parsing rule lives
 * in `app-frontend`.
 */
export function registerMobileAdapters(): void {
  if (registered) return;
  registered = true;

  // A missing or invalid built-in URL must not crash boot. The saved user
  // URL (read below) or the setup screen handle this case.
  let baseUrl: string | null = null;
  try {
    baseUrl = resolveApiBaseUrl(process.env.EXPO_PUBLIC_API_URL);
  } catch (error) {
    if (__DEV__) {
      console.warn(
        `[api] Built-in EXPO_PUBLIC_API_URL is not usable (${error instanceof Error ? error.message : 'unknown error'}). ` +
          'The app will use a saved URL, or show server setup.',
      );
    }
    baseUrl = null;
  }

  if (__DEV__ && baseUrl && isLoopbackBaseUrl(baseUrl)) {
    // A loopback host only works when the device forwards the port
    // (`adb reverse`) or goes through the Next.js proxy. Say it out loud so a
    // failing sign-in points at the config, not at Google.
    console.warn(
      `[api] EXPO_PUBLIC_API_URL points at this device (${baseUrl}). ` +
        'Use the host machine address or `adb reverse` the port.',
    );
  }

  configureStorageAdapter(mobileStorage);

  // Effective server config: the user's saved Settings value wins over the
  // baked-in EXPO_PUBLIC_API_URL, so a domain change needs no rebuild.
  // Storage must be registered before the persisted record can be read.
  // When neither exists, resolve returns null and no base URL is configured;
  // the root layout then shows the setup screen and no request can fire.
  const effectiveConfig = resolveServerConfigForApiBaseUrl(baseUrl);
  if (effectiveConfig) {
    applyServerConfig(effectiveConfig);
  }

  configureAuthAdapter(createMobileAuthAdapter(mobileStorage));
  setServerConfigLoader(() => getEffectiveServerConfig() ?? readPersistedServerConfig());
  configureThemeAdapter(createMobileThemeAdapter(mobileStorage));

  // Read on every request so joining a class takes effect immediately.
  configureEnrollmentCodeProvider(() => readGuestClass()?.enrollmentCode ?? null);
}
