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
 * Android emulators reach the host machine on 10.0.2.2. Point
 * `EXPO_PUBLIC_API_URL` at a LAN address when running on a physical device.
 */
const DEFAULT_API_URL = 'http://10.0.2.2:3000/api';

let registered = false;

/**
 * Swaps the shared frontend package's web adapters for native ones. Must run
 * before any query or request is issued, so it is called from the root layout
 * module body.
 */
export function registerMobileAdapters(): void {
  if (registered) return;
  registered = true;

  const baseUrl = (process.env.EXPO_PUBLIC_API_URL ?? DEFAULT_API_URL).replace(/\/$/, '');

  configureApiBaseUrl(baseUrl);
  configureStorageAdapter(mobileStorage);
  configureAuthAdapter(createMobileAuthAdapter(mobileStorage));
  configureThemeAdapter(createMobileThemeAdapter(mobileStorage));

  // Read on every request so joining a class takes effect immediately.
  configureEnrollmentCodeProvider(() => readGuestClass()?.enrollmentCode ?? null);
}
