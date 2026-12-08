import { Counter, Rate, Trend } from 'k6/metrics';

/**
 * Custom metrics shared by every journey.
 *
 * `endpoint_duration_ms` is the useful one for tuning: it is tagged by the
 * normalized endpoint, so a threshold can be attached to a single route.
 */
export const endpointDuration = new Trend('endpoint_duration_ms', true);
export const journeyDuration = new Trend('journey_duration_ms', true);
export const journeyFailed = new Rate('journey_failed');

export const apiErrors = new Counter('api_error_total');
export const unexpectedStatus = new Counter('unexpected_status_total');
export const rateLimited = new Counter('rate_limited_total');
