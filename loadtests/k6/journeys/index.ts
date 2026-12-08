/**
 * Journey registry. Names here must match the `exec` values in
 * config/profiles.ts and the exports of the entrypoint (main.ts).
 */

export { adminJourney } from './admin.ts';
export { guestJourney } from './guest.ts';
export { publicJourney } from './public.ts';
export { rateLimitJourney } from './rate-limit.ts';
export { studentJourney } from './student.ts';
export { webJourney } from './web.ts';
