import { envConfig } from '../config/environments.ts';

/**
 * Self-contained end-of-test summary: no jslib import, so the suite runs on an
 * air-gapped load generator. Writes a compact JSON report for CI artifacts.
 */

export interface MetricThresholdResult {
  ok: boolean;
}

export interface MetricSnapshot {
  values: Record<string, number>;
  thresholds?: Record<string, MetricThresholdResult>;
}

export interface SummaryData {
  metrics: Record<string, MetricSnapshot>;
}

function metricValue(metrics: Record<string, MetricSnapshot>, name: string, key: string): number {
  if (!metrics[name]?.values) return 0;
  return metrics[name].values[key] ?? 0;
}

function fixed(value: number, digits = 2): string {
  return Number.isFinite(value) ? value.toFixed(digits) : '-';
}

function failedThresholds(metrics: Record<string, MetricSnapshot>): string[] {
  const failed: string[] = [];

  for (const name of Object.keys(metrics)) {
    const thresholds = metrics[name]?.thresholds || {};
    for (const expression of Object.keys(thresholds)) {
      if (!thresholds[expression]?.ok) failed.push(`${name}: ${expression}`);
    }
  }

  return failed;
}

export function handleSummary(data: SummaryData): Record<string, string> {
  const metrics = data.metrics || {};
  const failed = failedThresholds(metrics);
  const profile = __ENV.PROFILE || 'smoke';
  const journey = __ENV.JOURNEY || 'mixed';
  const summaryPath = __ENV.SUMMARY_PATH || 'reports/summary.json';

  const lines = [
    '',
    `  go-quiz k6 — profile=${profile} journey=${journey} target=${envConfig.apiBaseUrl}`,
    '',
    `  http requests ......... ${fixed(metricValue(metrics, 'http_reqs', 'count'), 0)}`,
    `  request rate .......... ${fixed(metricValue(metrics, 'http_reqs', 'rate'))}/s`,
    `  failed requests ....... ${fixed(metricValue(metrics, 'http_req_failed', 'rate') * 100)}%`,
    `  latency avg ........... ${fixed(metricValue(metrics, 'http_req_duration', 'avg'))} ms`,
    `  latency p95 ........... ${fixed(metricValue(metrics, 'http_req_duration', 'p(95)'))} ms`,
    `  latency p99 ........... ${fixed(metricValue(metrics, 'http_req_duration', 'p(99)'))} ms`,
    `  checks passed ......... ${fixed(metricValue(metrics, 'checks', 'rate') * 100)}%`,
    `  journeys failed ....... ${fixed(metricValue(metrics, 'journey_failed', 'rate') * 100)}%`,
    `  rate limited (429) .... ${fixed(metricValue(metrics, 'rate_limited_total', 'count'), 0)}`,
    `  5xx responses ......... ${fixed(metricValue(metrics, 'api_error_total', 'count'), 0)}`,
    '',
    failed.length === 0
      ? '  thresholds: all passed'
      : `  thresholds FAILED:\n${failed.map((entry) => `    - ${entry}`).join('\n')}`,
    '',
  ];

  const report = {
    generatedAt: new Date().toISOString(),
    profile,
    journey,
    target: envConfig.apiBaseUrl,
    thresholdsFailed: failed,
    metrics: Object.keys(metrics).reduce<Record<string, Record<string, number>>>(
      (accumulator, name) => {
        accumulator[name] = metrics[name]?.values ?? {};
        return accumulator;
      },
      {},
    ),
  };

  return {
    stdout: lines.join('\n'),
    [summaryPath]: JSON.stringify(report, null, 2),
  };
}
