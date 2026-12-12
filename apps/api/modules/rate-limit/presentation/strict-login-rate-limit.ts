import { getSecuritySettings } from '../../../lib/security-settings';
import { clientIp, rateLimit } from './rate-limit.middleware';

const LOGIN_WINDOW_MS = 15 * 60_000;

/**
 * Strict sign-in gate on a key separate from the ordinary `auth` bucket.
 * The limit (loginMax) comes from the admin-managed security settings table,
 * refreshed into memory every 30s and on save — never env, never hard-coded.
 * Both the custom Google redirect and Better Auth's social endpoint are
 * covered in `index.ts`.
 */
export function strictLoginRateLimit() {
  return rateLimit({
    name: 'login',
    windowMs: LOGIN_WINDOW_MS,
    max: () => getSecuritySettings().rateLimit.loginMax,
    overallMax: 100_000,
    key: (c) => `ip:${clientIp(c)}`,
    overallKey: () => 'login',
    failOpen: true,
    message: 'Too many sign-in attempts. Wait 15 minutes and try again.',
  });
}
