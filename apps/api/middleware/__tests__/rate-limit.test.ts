import { describe, expect, test } from 'bun:test';
import { Hono } from 'hono';
import type { AppEnv } from '../../core/http/app-env';
import { rateLimit } from '../rate-limit';

describe('rateLimit', () => {
  test('allows up to the limit, then returns a 429 with headers', async () => {
    const app = new Hono<AppEnv>();
    app.use(
      '/limited',
      rateLimit({
        name: `test-${crypto.randomUUID()}`,
        windowMs: 60_000,
        max: 2,
        enabled: true,
      }),
    );
    app.get('/limited', (c) => c.json({ success: true, data: { ok: true } }));

    const first = await app.request('/limited');
    const second = await app.request('/limited');
    const third = await app.request('/limited');

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(first.headers.get('RateLimit-Limit')).toBe('2');
    expect(first.headers.get('RateLimit-Remaining')).toBe('1');
    expect(second.headers.get('RateLimit-Remaining')).toBe('0');

    expect(third.status).toBe(429);
    expect(third.headers.get('RateLimit-Remaining')).toBe('0');
    expect(third.headers.get('Retry-After')).toBeTruthy();

    const payload = (await third.json()) as {
      success: boolean;
      error: { code: string };
    };
    expect(payload.success).toBe(false);
    expect(payload.error.code).toBe('RATE_LIMITED');
  });

  test('does not count preflight requests', async () => {
    const app = new Hono<AppEnv>();
    app.use(
      '/limited',
      rateLimit({
        name: `test-${crypto.randomUUID()}`,
        windowMs: 60_000,
        max: 1,
        enabled: true,
      }),
    );
    app.get('/limited', (c) => c.text('ok'));

    await app.request('/limited', { method: 'OPTIONS' });
    const response = await app.request('/limited');
    expect(response.status).toBe(200);
  });
});
