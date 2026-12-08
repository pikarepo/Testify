import { webGet } from '../lib/api.ts';
import { allPassed } from '../lib/checks.ts';
import { runJourney, think } from '../lib/journey.ts';

/**
 * Next.js page traffic. The API can be healthy while SSR pages are slow, so a
 * load test that only calls /api/* misses half the user-visible latency.
 */
const DEFAULT_PATHS = ['/', '/practice', '/subjects'];

export function webJourney(): boolean {
  return runJourney('web', () => {
    const configured = (__ENV.WEB_PATHS || '')
      .split(',')
      .map((path) => path.trim())
      .filter(Boolean);
    const paths = configured.length > 0 ? configured : DEFAULT_PATHS;

    let ok = true;
    for (const path of paths) {
      ok = allPassed(ok, webGet(path, { expectedStatus: [200, 307, 308] }));
    }

    think();
    return ok;
  });
}
