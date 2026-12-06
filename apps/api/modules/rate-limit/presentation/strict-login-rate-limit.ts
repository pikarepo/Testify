import { clientIp, rateLimit } from './rate-limit.middleware';

const LOGIN_WINDOW_MS = 15 * 60_000;
const LOGIN_MAX_ATTEMPTS = 5;

/**
 * Strict sign-in gate: five attempts per IP per 15 minutes, on a key that is
 * separate from the ordinary `auth` policy. Both the custom Google redirect and
 * Better Auth's social endpoint are covered in `index.ts`.
 */
export function strictLoginRateLimit() {
  return rateLimit({
    name: 'login',
    windowMs: LOGIN_WINDOW_MS,
    max: LOGIN_MAX_ATTEMPTS,
    overallMax: 100_000,
    key: (c) => `ip:${clientIp(c)}`,
    overallKey: () => 'login',
    failOpen: false,
    message: 'Too many sign-in attempts. Wait 15 minutes and try again.',
  });
}
