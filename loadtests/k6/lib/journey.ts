import { sleep } from 'k6';
import { journeyDuration, journeyFailed } from './metrics.ts';

/**
 * Wrap a journey so one unexpected throw does not abort the VU silently, and
 * so every journey records duration + failure as tagged metrics.
 */
export function runJourney(name: string, steps: () => boolean): boolean {
  const startedAt = Date.now();
  let ok = false;

  try {
    ok = steps() !== false;
  } catch (error) {
    ok = false;
    console.error(`[journey:${name}] ${error instanceof Error ? error.stack : String(error)}`);
  }

  journeyDuration.add(Date.now() - startedAt, { journey: name });
  journeyFailed.add(!ok, { journey: name });

  return ok;
}

/** Real users read a page between requests; pacing also protects rate limits. */
export function think(): void {
  const base = Number(__ENV.THINK_TIME || 1);
  const seconds = Math.max(0, base);
  sleep(seconds * (0.5 + Math.random()));
}

/** Longer pause for flows that submit attempts (submit bucket: 10/min/user). */
export function pace(): void {
  const seconds = Number(__ENV.PACE_STUDENT || 6);
  sleep(Math.max(0, seconds));
}
