import type { Options } from 'k6/options';
import { envConfig } from './environments.ts';
import { buildScenarios, resolveJourney, resolveProfile } from './profiles.ts';
import { buildThresholds } from './thresholds.ts';

/**
 * Single place that turns env vars into k6 options. Keeping this out of the
 * entrypoint means the same suite can be wrapped by CI without duplicating the
 * scenario/threshold wiring.
 */
export function buildOptions(): Options {
  const profile = resolveProfile(__ENV.PROFILE);
  const journey = resolveJourney(__ENV.JOURNEY, profile);

  return {
    scenarios: buildScenarios(journey, profile),
    thresholds: buildThresholds(profile, journey),
    summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
    userAgent: 'k6-go-quiz-loadtest/1.0',
    setupTimeout: '120s',
    teardownTimeout: '60s',
    tags: {
      testid: __ENV.TEST_ID || 'go-quiz-loadtest',
      profile,
      journey,
      env: envConfig.name,
    },
  };
}
