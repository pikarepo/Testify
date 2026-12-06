import { describe, expect, test } from 'bun:test';
import { Hono } from 'hono';
import type { AppEnv } from '../../core/http/app-env';
import { rateLimit } from '../../modules/rate-limit/presentation/rate-limit.middleware';
import { strictLoginRateLimit } from '../../modules/rate-limit/presentation/strict-login-rate-limit';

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

  test('applies the per-IP bucket even when the user bucket has capacity', async () => {
    const app = new Hono<AppEnv>();
    const ip = crypto.randomUUID();
    app.use(
      '/limited',
      rateLimit({
        name: `test-${crypto.randomUUID()}`,
        windowMs: 60_000,
        max: 100,
        ipMax: 2,
        overallMax: 100,
        ipKey: () => ip,
        overallKey: () => crypto.randomUUID(),
        key: () => crypto.randomUUID(),
        enabled: true,
      }),
    );
    app.get('/limited', (c) => c.text('ok'));

    expect((await app.request('/limited')).status).toBe(200);
    expect((await app.request('/limited')).status).toBe(200);
    expect((await app.request('/limited')).status).toBe(429);
  });

  test('the strict login limiter blocks the sixth attempt in its window', async () => {
    const app = new Hono<AppEnv>();
    app.use('/signin', strictLoginRateLimit());
    app.get('/signin', (c) => c.text('ok'));

    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect((await app.request('/signin')).status).toBe(200);
    }
    const blocked = await app.request('/signin');
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('Retry-After')).toBeTruthy();
  });

  test('shares the overall bucket across different policies and IPs', async () => {
    const scope = crypto.randomUUID();
    const requests: Array<Response | Promise<Response>> = [];

    for (let index = 0; index < 3; index += 1) {
      const app = new Hono<AppEnv>();
      app.use(
        '/limited',
        rateLimit({
          name: `test-${crypto.randomUUID()}`,
          windowMs: 60_000,
          max: 100,
          ipMax: 100,
          overallMax: 2,
          ipKey: () => crypto.randomUUID(),
          overallKey: () => scope,
          key: () => crypto.randomUUID(),
          enabled: true,
        }),
      );
      app.get('/limited', (c) => c.text('ok'));
      requests.push(app.request('/limited'));
    }

    const statuses = await Promise.all(
      requests.map((request) => Promise.resolve(request).then((response) => response.status)),
    );
    expect(statuses).toEqual([200, 200, 429]);
  });
});
