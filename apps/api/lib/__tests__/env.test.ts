import { describe, expect, test } from 'bun:test';
import { isServiceRoleKey } from '../env';

function jwtWithRole(role: string): string {
  const payload = Buffer.from(JSON.stringify({ role })).toString('base64url');
  return `header.${payload}.signature`;
}

describe('isServiceRoleKey', () => {
  test('accepts modern and legacy service-role keys', () => {
    expect(isServiceRoleKey('sb_secret_example')).toBe(true);
    expect(isServiceRoleKey(jwtWithRole('service_role'))).toBe(true);
  });

  test('rejects anonymous/publishable keys and malformed values', () => {
    expect(isServiceRoleKey('')).toBe(false);
    expect(isServiceRoleKey(undefined)).toBe(false);
    expect(isServiceRoleKey('sb_publishable_example')).toBe(false);
    expect(isServiceRoleKey(jwtWithRole('anon'))).toBe(false);
    expect(isServiceRoleKey('not-a-key')).toBe(false);
  });
});
