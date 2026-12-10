import { randomBytes } from 'node:crypto';

interface MobileHandoffRecord {
  sessionToken: string;
  expiresAt: number;
}

const TTL_MS = 2 * 60 * 1000;
const store = new Map<string, MobileHandoffRecord>();

function cleanup(): void {
  const now = Date.now();
  for (const [code, record] of store) {
    if (record.expiresAt <= now) store.delete(code);
  }
}

export function createMobileHandoffCode(sessionToken: string): string {
  cleanup();
  const code = randomBytes(24).toString('base64url');
  store.set(code, { sessionToken, expiresAt: Date.now() + TTL_MS });
  return code;
}

export function consumeMobileHandoffCode(code: string): string | null {
  cleanup();
  const record = store.get(code);
  if (!record) return null;
  store.delete(code);
  if (record.expiresAt <= Date.now()) return null;
  return record.sessionToken;
}
