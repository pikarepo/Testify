import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

export type TestOutcome =
  'PASS' | 'FAIL' | 'VULNERABILITY' | 'BLOCKED' | 'INCONCLUSIVE' | 'ERROR' | 'SKIPPED';

export type TestResult = {
  name: string;
  file: string;
  outcome: TestOutcome;
  throttledRequests: number;
  error?: string;
};

export type EndpointMetric = {
  method: string;
  path: string;
  auth: string;
  requests: number;
};

export type AttackAttempt = {
  attack: string;
  target: string;
  result: string;
};

export const metrics = {
  startedAt: new Date().toISOString(),
  finishedAt: '',
  httpRequests: 0,
  retries: 0,
  failedConnections: 0,
  throttledRequests: 0,
  assertions: 0,
  requestBudget: Number.parseInt(process.env.SECURITY_TEST_MAX_REQUESTS ?? '800', 10) || 800,
  concurrency: Math.min(
    20,
    Math.max(1, Number.parseInt(process.env.SECURITY_TEST_CONCURRENCY ?? '5', 10) || 5),
  ),
  requestDelayMs: Math.max(
    0,
    Number.parseInt(process.env.SECURITY_TEST_REQUEST_DELAY_MS ?? '0', 10) || 0,
  ),
  maxRetryAfterMs: Math.max(
    0,
    Number.parseInt(process.env.SECURITY_TEST_MAX_RETRY_AFTER_MS ?? '1000', 10) || 1000,
  ),
  endpoints: {} as Record<string, EndpointMetric>,
  attackAttempts: [] as AttackAttempt[],
  testResults: [] as TestResult[],
};

export function recordHttpRequest(input: {
  method: string;
  path: string;
  identity?: { role?: string; id?: string } | null;
  throttled: boolean;
}): void {
  metrics.httpRequests += 1;

  const key = `${input.method} ${input.path}`;
  const existing = metrics.endpoints[key];

  if (existing) {
    existing.requests += 1;
  } else {
    metrics.endpoints[key] = {
      method: input.method,
      path: input.path,
      auth: input.identity?.role ? input.identity.role : 'anonymous',
      requests: 1,
    };
  }

  if (input.throttled) {
    metrics.throttledRequests += 1;
  }
}

export function recordRetry(): void {
  metrics.retries += 1;
}

export function recordFailedConnection(): void {
  metrics.failedConnections += 1;
}

export function recordAssertion(): void {
  metrics.assertions += 1;
}

export function recordAttackAttempt(attempt: AttackAttempt): void {
  metrics.attackAttempts.push(attempt);
}

export function recordTestResult(result: TestResult): void {
  metrics.testResults.push(result);
}

export function writeRuntimeMetrics(): void {
  metrics.finishedAt = new Date().toISOString();
  const outputPath = join(import.meta.dir, '..', 'reporting', 'runtime-metrics.json');
  writeFileSync(outputPath, `${JSON.stringify(metrics, null, 2)}\n`);
}

process.on('beforeExit', () => {
  try {
    writeRuntimeMetrics();
  } catch {
    // Do not hide test failures with report-write failures.
  }
});
