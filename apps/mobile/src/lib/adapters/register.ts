import {
  configureApiBaseUrl,
  configureAuthAdapter,
  configureEnrollmentCodeProvider,
  configureStorageAdapter,
  configureThemeAdapter,
} from 'app-frontend';
import { readGuestClass } from '@/lib/guest-class';
import { createMobileAuthAdapter } from './mobile-auth';
import { mobileStorage } from './mobile-storage';
import { createMobileThemeAdapter } from './mobile-theme';

/**
 * The API base URL comes only from `EXPO_PUBLIC_API_URL` (set in
 * `apps/mobile/.env` or the Android CI workflow). There is deliberately no
 * hard-coded fallback: a release APK that silently points at a dev machine or
 * at a stale host makes Google sign-in look broken when the server was never
 * reached.
 *
 * `EXPO_PUBLIC_API_URL` is hand-edited, so accept a missing scheme
 * (`localhost:8000/api` was the common mistake) and trailing slashes. Without
 * a scheme React Native's fetch rejects the URL before it reaches the network
 * and Google sign-in appears to do nothing.
 */
function normalizeApiBaseUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  return withScheme.replace(/\/+$/, '');
}

function resolveApiBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (!configured) {
    throw new Error(
      'EXPO_PUBLIC_API_URL is not set. Create apps/mobile/.env with the API base URL ' +
        '(including the /api suffix) and rebuild; Expo inlines it at build time.',
    );
  }

  const normalized = normalizeApiBaseUrl(configured);
  if (!/^https?:\/\//i.test(normalized)) {
    throw new Error(`EXPO_PUBLIC_API_URL must be an absolute http(s) URL, got "${configured}".`);
  }
  return normalized;
}

let registered = false;

/**
 * Swaps the shared frontend package's web adapters for native ones. Must run
 * before any query or request is issued, so it is called from the root layout
 * module body.
 */
export function registerMobileAdapters(): void {
  if (registered) return;
  registered = true;

  const baseUrl = resolveApiBaseUrl();

  if (__DEV__) {
    // A loopback host only works when the device forwards the port
    // (`adb reverse`) or goes through the Next.js proxy. Say it out loud so a
    // failing sign-in points at the config, not at Google.
    if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(baseUrl)) {
      console.warn(
        `[api] EXPO_PUBLIC_API_URL points at this device (${baseUrl}). ` +
          'Use the host machine address or `adb reverse` the port.',
      );
    }
  }

  configureApiBaseUrl(baseUrl);
  configureStorageAdapter(mobileStorage);
  configureAuthAdapter(createMobileAuthAdapter(mobileStorage));
  configureThemeAdapter(createMobileThemeAdapter(mobileStorage));

  // Read on every request so joining a class takes effect immediately.
  configureEnrollmentCodeProvider(() => readGuestClass()?.enrollmentCode ?? null);
}
