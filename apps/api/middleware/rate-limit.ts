import type { ProfileSnapshot } from 'app-domain';
import { getConnInfo } from 'hono/bun';
import { createMiddleware } from 'hono/factory';
import type { Context } from 'hono';
import type { AppEnv } from '../core/http/app-env';
import { env } from '../lib/env';
import { getRedis } from '../lib/redis';
import { getSecuritySettings } from '../lib/security-settings';

export interface RateLimitOptions {
  /** Namespace for this policy, e.g. `api`, `auth`, `attempt-submit`. */
  name: string;
  /** Numeric values keep the old behavior; functions read live admin settings. */
  windowMs?: number | (() => number);
  max: number | (() => number);
  enabled?: boolean | (() => boolean);
  /** Override the identity; by default an authenticated user id or client IP. */
  key?: (c: Context<AppEnv>) => string | null | undefined;
  failOpen?: boolean;
  message?: string;
}

interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

/**
 * Sliding-window log in Redis.
 *
 * The sorted set stores one member per accepted request, scored by timestamp.
 * The Lua script removes expired members, checks the count, inserts the new
 * member, and returns remaining capacity in one atomic operation, so parallel
 * requests cannot overrun the limit.
 */
const SLIDING_WINDOW_SCRIPT = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]

redis.call('ZREMRANGEBYSCORE', key, 0, now - window)
local count = redis.call('ZCARD', key)

if count < limit then
  redis.call('ZADD', key, now, member)
  redis.call('PEXPIRE', key, window)
  return {1, limit - count - 1, 0}
end

local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
local retry = window
if oldest[2] then
  retry = math.max(1, math.ceil(tonumber(oldest[2]) + window - now))
end
return {0, 0, retry}
`;

class MemorySlidingWindow {
  private readonly hits = new Map<string, number[]>();

  consume(key: string, now: number, windowMs: number, max: number): RateLimitResult {
    const cutoff = now - windowMs;
    const timestamps = (this.hits.get(key) ?? []).filter((timestamp) => timestamp > cutoff);

    if (timestamps.length >= max) {
      this.hits.set(key, timestamps);
      return {
        allowed: false,
        remaining: 0,
        retryAfterMs: Math.max(1, (timestamps[0] ?? now) + windowMs - now),
      };
    }

    timestamps.push(now);
    this.hits.set(key, timestamps);

    // Bound memory on a long-running process with many distinct IPs.
    if (this.hits.size > 10_000) {
      for (const [entryKey, entryHits] of this.hits) {
        const live = entryHits.filter((timestamp) => timestamp > cutoff);
        if (live.length === 0) this.hits.delete(entryKey);
        else this.hits.set(entryKey, live);
      }
    }

    return { allowed: true, remaining: max - timestamps.length, retryAfterMs: 0 };
  }
}

async function consumeRedis(
  redis: ReturnType<typeof getRedis>,
  key: string,
  now: number,
  windowMs: number,
  max: number,
): Promise<RateLimitResult> {
  if (!redis) throw new Error('Redis is not configured.');

  const member = `${now}:${crypto.randomUUID()}`;
  const raw = await redis.eval(
    SLIDING_WINDOW_SCRIPT,
    1,
    key,
    String(now),
    String(windowMs),
    String(max),
    member,
  );

  const values = (raw as Array<number | string>).map(Number);
  const allowed = values[0] === 1;
  const remaining = Number.isFinite(values[1]) ? Number(values[1]) : 0;
  const retryAfterMs = Number.isFinite(values[2]) ? Number(values[2]) : 0;

  return { allowed, remaining, retryAfterMs };
}

function clientIp(c: Context<AppEnv>): string {
  // Forwarded headers are only safe when a trusted proxy sets them.
  if (env.trustProxy) {
    const forwarded = c.req.header('x-forwarded-for');
    if (forwarded) {
      return forwarded.split(',')[0]?.trim() || 'unknown';
    }
  }

  try {
    return getConnInfo(c).remote.address ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

let warnedFallback = false;

export function rateLimit(options: RateLimitOptions) {
  const memory = new MemorySlidingWindow();
  const failOpen = options.failOpen ?? env.rateLimitFailOpen;

  return createMiddleware<AppEnv>(async (c, next) => {
    const settings = getSecuritySettings();
    const enabled =
      typeof options.enabled === 'function'
        ? options.enabled()
        : options.enabled ?? settings.rateLimit.enabled;

    if (!enabled || c.req.method === 'OPTIONS') {
      await next();
      return;
    }

    const windowMs =
      (typeof options.windowMs === 'function' ? options.windowMs() : options.windowMs) ??
      settings.rateLimit.windowMs;
    const max = typeof options.max === 'function' ? options.max() : options.max;

    const profile = c.get('profile') as ProfileSnapshot | undefined;
    const identity =
      options.key?.(c) ?? profile?.id ?? `ip:${clientIp(c)}`;
    const key = `${env.rateLimitPrefix}:${options.name}:${identity}`;
    const now = Date.now();

    let result: RateLimitResult;
    let backend: 'redis' | 'memory' = 'memory';

    try {
      const redis = getRedis();
      if (!redis) {
        result = memory.consume(key, now, windowMs, max);
      } else {
        result = await consumeRedis(redis, key, now, windowMs, max);
        backend = 'redis';
      }
    } catch (error) {
      if (!failOpen) {
        c.header('Retry-After', '5');
        return c.json(
          {
            success: false,
            error: {
              code: 'RATE_LIMIT_UNAVAILABLE',
              message: 'Rate limiting is temporarily unavailable. Try again shortly.',
            },
          },
          503,
        );
      }

      if (!warnedFallback) {
        warnedFallback = true;
        console.warn(
          `[rate-limit] Redis failed; using memory fallback: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
      result = memory.consume(key, now, windowMs, max);
    }

    const resetSeconds = Math.max(
      1,
      Math.ceil((result.retryAfterMs || windowMs) / 1000),
    );

    c.header('RateLimit-Limit', String(max));
    c.header('RateLimit-Remaining', String(result.remaining));
    c.header('RateLimit-Reset', String(resetSeconds));
    c.header('RateLimit-Policy', `${max};w=${Math.ceil(windowMs / 1000)}`);
    c.header('X-RateLimit-Backend', backend);

    if (!result.allowed) {
      c.header('Retry-After', String(resetSeconds));
      return c.json(
        {
          success: false,
          error: {
            code: 'RATE_LIMITED',
            message: options.message ?? 'Too many requests. Please try again shortly.',
          },
        },
        429,
      );
    }

    await next();
  });
}
