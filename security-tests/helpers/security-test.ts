import { test as bunTest } from 'bun:test';
import { recordTestResult } from './metrics';
import { type TestContext, testContextStorage } from './test-context';

type SecurityTestFunction = () => void | Promise<void>;

function callerFile(): string {
  const stack = new Error().stack ?? '';
  const match = stack.match(/\/security-tests\/[^)\s]+\.ts/);
  return match ? match[0].replace(/^\//, '') : 'unknown';
}

function wrapTest(name: string, fn: SecurityTestFunction): SecurityTestFunction {
  return async () => {
    const context: TestContext = {
      name,
      file: callerFile(),
      throttledRequests: 0,
      expectsThrottle: false,
      assertionCount: 0,
    };

    await testContextStorage.run(context, async () => {
      try {
        await fn();
        const outcome =
          context.throttledRequests > 0 && !context.expectsThrottle ? 'BLOCKED' : 'PASS';
        recordTestResult({
          name,
          file: context.file,
          outcome,
          throttledRequests: context.throttledRequests,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const outcome = context.throttledRequests > 0 ? 'BLOCKED' : 'FAIL';
        recordTestResult({
          name: context.name,
          file: context.file,
          outcome,
          throttledRequests: context.throttledRequests,
          error: message.slice(0, 500),
        });

        if (outcome === 'BLOCKED') {
          return;
        }

        throw error;
      }
    });
  };
}

export function securityTest(name: string, fn: SecurityTestFunction, timeout?: number): void {
  if (timeout) {
    bunTest(name, wrapTest(name, fn), timeout);
  } else {
    bunTest(name, wrapTest(name, fn));
  }
}

securityTest.skipIf = (condition: boolean) => {
  return (name: string, fn: SecurityTestFunction, timeout?: number): void => {
    if (condition) {
      bunTest.skip(name, fn);
      return;
    }

    securityTest(name, fn, timeout);
  };
};

securityTest.only = (name: string, fn: SecurityTestFunction): void => {
  bunTest.only(name, wrapTest(name, fn));
};
