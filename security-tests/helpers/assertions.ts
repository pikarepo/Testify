import { expect } from 'bun:test';
import type { ApiResponse } from './api-client';

export type ErrorDetails = {
  code: string;
  message: string;
  issues?: unknown;
};

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function getErrorDetails(response: ApiResponse): ErrorDetails | null {
  if (
    !isRecord(response.data) ||
    response.data.success !== false ||
    !isRecord(response.data.error)
  ) {
    return null;
  }

  const code = response.data.error.code;
  const message = response.data.error.message;

  if (typeof code !== 'string' || typeof message !== 'string') {
    return null;
  }

  return { code, message, issues: response.data.error.issues };
}

export function expectSuccess(response: ApiResponse): Record<string, unknown> {
  expect(response.status).toBeGreaterThanOrEqual(200);
  expect(response.status).toBeLessThan(300);
  expect(isRecord(response.data)).toBe(true);

  if (!isRecord(response.data)) {
    throw new Error(`Expected JSON object response, got: ${response.text.slice(0, 200)}`);
  }

  expect(response.data.success).toBe(true);
  return response.data;
}

export function expectError(
  response: ApiResponse,
  expectedStatuses: number[],
  expectedCode?: string,
): ErrorDetails {
  expect(expectedStatuses).toContain(response.status);
  const details = getErrorDetails(response);

  if (!details) {
    throw new Error(`Expected error envelope, got: ${response.text.slice(0, 200)}`);
  }

  if (expectedCode) {
    expect(details.code).toBe(expectedCode);
  }

  expectNoInternalDisclosure(response.text);
  return details;
}

export function expectNoInternalDisclosure(text: string): void {
  expect(text).not.toContain('"stack"');
  expect(text).not.toContain('/home/');
  expect(text).not.toContain('node_modules');
  expect(text).not.toContain('postgres://');
  expect(text).not.toContain('DATABASE_URL');
  expect(text).not.toContain('Error:');
}

export function expectSecurityHeaders(response: ApiResponse): void {
  expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  expect(response.headers.get('x-frame-options')).toBe('DENY');
  expect(response.headers.get('referrer-policy')).toBe('no-referrer');
  expect(response.headers.get('strict-transport-security')).toBeTruthy();
  expect(response.headers.get('content-security-policy')).toBeTruthy();
  expect(response.headers.get('x-powered-by')).toBeNull();
}

export function collectKeys(value: unknown, keys: Set<string>): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      collectKeys(item, keys);
    }
    return;
  }

  if (!isRecord(value)) {
    return;
  }

  for (const [key, child] of Object.entries(value)) {
    keys.add(key);
    collectKeys(child, keys);
  }
}

export function expectNoSensitiveKeys(value: unknown, forbiddenKeys: string[]): void {
  const keys = new Set<string>();
  collectKeys(value, keys);

  for (const key of forbiddenKeys) {
    expect(keys.has(key)).toBe(false);
  }
}

export function extractDataId(response: ApiResponse): string | null {
  if (!isRecord(response.data) || !isRecord(response.data.data)) {
    return null;
  }

  const id = response.data.data.id;
  return typeof id === 'string' ? id : null;
}

export function extractDataArray(response: ApiResponse): unknown[] {
  if (!isRecord(response.data) || !Array.isArray(response.data.data)) {
    return [];
  }

  return response.data.data;
}
