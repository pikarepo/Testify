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
 * workflow), then from the built-in constant in `server-config.ts`.
 * Registration must never throw: a missing built-in URL falls back to the
 * constant, and any other failure is caught below so the app still shows its
 * setup screen instead of crashing at boot.
 *
 * Boot order is the fix for "the app does not open after the URL feature":
 * storage is registered first (inside `trySafe`), the saved URL is resolved
 * next, and every later step runs only if the earlier ones worked. A storage
 * fault (for example expo-sqlite not yet ready) can no longer abort the whole
 * root layout module and leave the splash screen forever.
 */
export function registerMobileAdapters(): void {
  if (registered) return;
  registered = true;

  const safe = (label: string, step: () => void): void => {
    try {
      step();
    } catch (error) {
      if (__DEV__) {
        console.warn(
          `[boot] ${label} failed (${error instanceof Error ? error.message : 'unknown error'}). Continuing.`,
        );
      }
    }
  };

  // 1) Storage is set up first, so no request can fire before the saved URL
  //    is read.
  safe('storage adapter', () => configureStorageAdapter(mobileStorage));

  // 2) The built-in URL may be missing in a release build built without the
  //    environment variable. resolveServerConfigForApiBaseUrl falls back to
  //    the built-in constant, so the app always has a valid URL at boot.
  let baseUrl: string | null = null;
  try {
    baseUrl = resolveApiBaseUrl(process.env.EXPO_PUBLIC_API_URL);
  } catch (error) {
    if (__DEV__) {
      console.warn(
        `[api] Built-in EXPO_PUBLIC_API_URL is not usable (${error instanceof Error ? error.message : 'unknown error'}). ` +
          'The app will use a saved URL or the built-in constant.',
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

  // 3) Effective server config: the user's saved Settings value wins over the
  //    built-in URL, so a domain change needs no rebuild. When neither
  //    exists, resolve returns null and no base URL is configured; the root
  //    layout then shows the setup screen and no request can fire.
  safe('server config', () => {
    const effectiveConfig = resolveServerConfigForApiBaseUrl(baseUrl);
    if (effectiveConfig) {
      applyServerConfig(effectiveConfig);
    }
  });

  // 4) Auth, update loader, theme, and enrollment provider. Each step is
  //    guarded so one failure cannot stop the others or the boot.
  safe('auth adapter', () => configureAuthAdapter(createMobileAuthAdapter(mobileStorage)));
  safe('update server loader', () =>
    setServerConfigLoader(() => getEffectiveServerConfig() ?? readPersistedServerConfig()),
  );
  safe('theme adapter', () => configureThemeAdapter(createMobileThemeAdapter(mobileStorage)));

  // Read on every request so joining a class takes effect immediately.
  safe('enrollment code provider', () =>
    configureEnrollmentCodeProvider(() => readGuestClass()?.enrollmentCode ?? null),
  );
}
