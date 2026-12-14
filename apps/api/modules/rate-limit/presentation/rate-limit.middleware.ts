import { isIP } from 'node:net';
import type { ProfileSnapshot } from 'app-domain';
import type { Context } from 'hono';
import { getConnInfo } from 'hono/bun';
import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../../../core/http/app-env';
import { env } from '../../../lib/env';
import { getSecuritySettings } from '../../../lib/security-settings';
import type { RateLimiter } from '../application/ports/rate-limiter';
import { MemoryRateLimiter } from '../infrastructure/memory-rate-limiter';
import { RedisRateLimiter } from '../infrastructure/redis-rate-limiter';

export interface RateLimitOptions {
  /** Namespace for this policy, e.g. `api`, `auth`, `attempt-submit`. */
  name: string;
  /** Per-identity limit (user id when signed in, otherwise client IP). */
  windowMs?: number | (() => number);
  max: number | (() => number);
  /** Every request also consumes a shared per-IP and a global bucket. */
  ipMax?: number | (() => number);
  overallMax?: number | (() => number);
  enabled?: boolean | (() => boolean);
  /** Override the identity; by default an authenticated user id or client IP. */
  key?: (c: Context<AppEnv>) => string | null | undefined;
  /** Override the IP bucket identity. Mainly useful for isolated tests. */
  ipKey?: (c: Context<AppEnv>) => string | null | undefined;
  /** Override the global bucket identity. Mainly useful for isolated tests. */
  overallKey?: (c: Context<AppEnv>) => string | null | undefined;
  failOpen?: boolean;
  message?: string;
}

interface Bucket {
  limiter: RateLimiter;
  memory: RateLimiter;
  key: string;
  max: number;
}

function resolve<T>(value: T | (() => T) | undefined, fallback: T): T {
  if (typeof value === 'function') return (value as () => T)();
  return value ?? fallback;
}

/**
 * Pick the client address out of a forwarding chain. A proxy appends the peer
 * it saw to the end of `X-Forwarded-For`, so only the last `hops` entries were
 * written by our own infrastructure. Everything before them is client-supplied
 * and must never key a rate-limit bucket, or one client could rotate its own
 * address and bypass every per-IP quota.
 */
function isIpAddress(value: string | undefined): value is string {
  if (!value) return false;
  return isIP(value) !== 0;
}

export function forwardedClientIp(
  headers: { forwardedFor?: string; realIp?: string },
  hops: number,
): string | null {
  const chain =
    headers.forwardedFor
      ?.split(',')
      .map((entry) => entry.trim())
      .filter(Boolean) ?? [];
  const trustedHop = chain[chain.length - Math.max(1, Math.trunc(hops))];
  const forwarded = isIpAddress(trustedHop) ? trustedHop : null;
  const candidate = forwarded ?? headers.realIp?.trim();
  return isIpAddress(candidate) ? candidate : null;
}

export function clientIp(c: Context<AppEnv>): string {
  // Forwarded headers are only safe when a trusted proxy sets them.
  if (env.trustProxy) {
    const forwarded = forwardedClientIp(
      {
        forwardedFor: c.req.header('x-forwarded-for'),
        realIp: c.req.header('x-real-ip'),
      },
      env.trustedProxyHops,
    );
    if (forwarded) return forwarded;
  }

  try {
    return getConnInfo(c).remote.address ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

// IP and global quotas are shared by every policy, so their in-memory fallback
// must also be shared. Redis already keys these buckets globally.
const redisLimiter = new RedisRateLimiter();
const ipMemory = new MemoryRateLimiter();
const overallMemory = new MemoryRateLimiter();

let warnedFallback = false;

function warnFallback(error: unknown): void {
  if (warnedFallback) return;
  warnedFallback = true;
  console.warn(
    `[rate-limit] Redis failed; using memory fallback: ${
      error instanceof Error ? error.message : String(error)
    }`,
  );
}

export function rateLimit(options: RateLimitOptions) {
  const policyMemory = new MemoryRateLimiter();
  const failOpen = options.failOpen ?? env.rateLimitFailOpen;

  return createMiddleware<AppEnv>(async (c, next) => {
    const settings = getSecuritySettings();
    const enabled = resolve(options.enabled, settings.rateLimit.enabled);

    if (!enabled || c.req.method === 'OPTIONS') {
      await next();
      return;
    }

    const windowMs = resolve(options.windowMs, settings.rateLimit.windowMs);
    const max = resolve(options.max, settings.rateLimit.max);
    const ipMax = resolve(options.ipMax, settings.rateLimit.ipMax);
    const overallMax = resolve(options.overallMax, settings.rateLimit.overallMax);

    const profile = c.get('profile') as ProfileSnapshot | undefined;
    const ipIdentity = `ip:${options.ipKey?.(c) ?? clientIp(c)}`;
    const identity = options.key?.(c) ?? profile?.id ?? ipIdentity;
    const overallIdentity = options.overallKey?.(c) ?? 'all';
    const redisConfigured = Boolean(env.redisUrl);

    const buckets: Bucket[] = [
      {
        limiter: redisLimiter,
        memory: policyMemory,
        key: `${env.rateLimitPrefix}:${options.name}:${identity}`,
        max,
      },
      {
        limiter: redisLimiter,
        memory: ipMemory,
        key: `${env.rateLimitPrefix}:per-ip:${ipIdentity}`,
        max: ipMax,
      },
      {
        limiter: redisLimiter,
        memory: overallMemory,
        key: `${env.rateLimitPrefix}:overall:${overallIdentity}`,
        max: overallMax,
      },
    ];

    let backend: 'redis' | 'memory' = 'memory';
    let policyResult: Awaited<ReturnType<RateLimiter['consume']>> | null = null;

    for (const bucket of buckets) {
      let result: Awaited<ReturnType<RateLimiter['consume']>>;
      try {
        if (redisConfigured) {
          result = await bucket.limiter.consume(bucket.key, bucket.max, windowMs);
          backend = 'redis';
        } else {
          result = await bucket.memory.consume(bucket.key, bucket.max, windowMs);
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
        warnFallback(error);
        result = await bucket.memory.consume(bucket.key, bucket.max, windowMs);
      }

      policyResult ??= result;

      if (!result.allowed) {
        const resetSeconds = Math.max(1, Math.ceil((result.retryAfterMs || windowMs) / 1000));
        c.header('RateLimit-Limit', String(bucket.max));
        c.header('RateLimit-Remaining', '0');
        c.header('RateLimit-Reset', String(resetSeconds));
        c.header('RateLimit-Policy', `${bucket.max};w=${Math.ceil(windowMs / 1000)}`);
        c.header('X-RateLimit-Backend', backend);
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
    }

    const resetSeconds = Math.max(
      1,
      Math.ceil(((policyResult?.retryAfterMs ?? 0) || windowMs) / 1000),
    );

    c.header('RateLimit-Limit', String(max));
    c.header('RateLimit-Remaining', String(policyResult?.remaining ?? max));
    c.header('RateLimit-Reset', String(resetSeconds));
    c.header('RateLimit-Policy', `${max};w=${Math.ceil(windowMs / 1000)}`);
    c.header('X-RateLimit-Backend', backend);

    await next();
  });
}
