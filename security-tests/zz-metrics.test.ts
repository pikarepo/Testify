import { expect } from 'bun:test';
import { writeRuntimeMetrics } from './helpers/metrics';
import { securityTest as test } from './helpers/security-test';

test('write runtime metrics', () => {
  writeRuntimeMetrics();
  expect(true).toBe(true);
});
