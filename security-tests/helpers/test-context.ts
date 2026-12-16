import { AsyncLocalStorage } from 'node:async_hooks';

export type TestOutcome =
  'PASS' | 'FAIL' | 'VULNERABILITY' | 'BLOCKED' | 'INCONCLUSIVE' | 'ERROR' | 'SKIPPED';

export type TestContext = {
  name: string;
  file: string;
  throttledRequests: number;
  expectsThrottle: boolean;
  assertionCount: number;
};

export const testContextStorage = new AsyncLocalStorage<TestContext>();

export function currentTestContext(): TestContext | undefined {
  return testContextStorage.getStore();
}

export function recordThrottledRequest(): void {
  const context = currentTestContext();
  if (context) {
    context.throttledRequests += 1;
  }
}

export function markExpectsThrottle(): void {
  const context = currentTestContext();
  if (context) {
    context.expectsThrottle = true;
  }
}

export function incrementAssertionCount(): void {
  const context = currentTestContext();
  if (context) {
    context.assertionCount += 1;
  }
}
