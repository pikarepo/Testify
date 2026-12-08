import type { JourneySelection, ProfileName } from './profiles.ts';

type SafeThreshold = string | { threshold: string; abortOnFail?: boolean; delayAbortEval?: string };

/**
 * Service-level objectives, expressed as k6 thresholds.
 *
 * `http_req_failed` only counts genuinely unexpected statuses because every
 * request declares its expected statuses through `http.expectedStatuses()`.
 * A 401/403/409 that a journey expects does not pollute the failure rate.
 */
export function buildThresholds(
  profile: ProfileName,
  journey: JourneySelection,
): Record<string, SafeThreshold[]> {
  const isSmoke = profile === 'smoke';
  const isRateLimit = journey === 'rate-limit';
  const isLongRun =
    profile === 'soak' || profile === 'stress' || profile === 'spike' || profile === 'capacity';

  const thresholds: Record<string, SafeThreshold[]> = {
    // Zero tolerance for 5xx/connection errors: the API is expected to be
    // correct under load, not merely fast.
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
    journey_failed: ['rate<0.01'],
    api_error_total: ['count<1'],
    endpoint_duration_ms: [isSmoke ? 'p(95)<500' : 'p(95)<900'],
    journey_duration_ms: [isLongRun ? 'p(95)<15000' : 'p(95)<8000'],
    http_req_duration: isLongRun ? ['p(95)<1500', 'p(99)<3000'] : ['p(95)<800', 'p(99)<1500'],
  };

  if (isRateLimit) {
    // Proves the limiter actually fired, not just that requests succeeded.
    thresholds.rate_limited_total = ['count>0'];
  }

  /**
   * Blast-radius control: stop a run that is already failing instead of
   * hammering a struggling database for another twenty minutes. Disabled for
   * the profiles whose purpose is to observe degradation.
   */
  const abortOnFailure =
    profile !== 'capacity' &&
    profile !== 'stress' &&
    profile !== 'spike' &&
    __ENV.ABORT_ON_FAIL !== 'false';

  if (abortOnFailure) {
    thresholds.http_req_failed = [
      'rate<0.01',
      { threshold: 'rate<0.05', abortOnFail: true, delayAbortEval: '30s' },
    ];
    thresholds.api_error_total = [
      { threshold: 'count<1', abortOnFail: true, delayAbortEval: '30s' },
    ];
  }

  return thresholds;
}
