import Redis from 'ioredis';
import { env } from './env';

let client: Redis | null = null;
let warned = false;

/**
 * One shared connection for rate limiting. `enableOfflineQueue: false` makes
 * commands fail fast when Redis is down, so the middleware can fall back to
 * memory instead of adding connection latency to every request.
 */
export function getRedis(): Redis | null {
  if (!env.redisUrl) return null;

  if (!client) {
    client = new Redis(env.redisUrl, {
      lazyConnect: false,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 1500,
      retryStrategy: (times) => Math.min(times * 200, 2000),
    });

    client.on('error', (error) => {
      if (!warned) {
        warned = true;
        console.warn(
          `[redis] unavailable; rate limiting is using the memory fallback: ${error.message}`,
        );
      }
    });
    client.on('ready', () => {
      warned = false;
    });
  }

  return client;
}

export function isRedisConfigured(): boolean {
  return Boolean(env.redisUrl);
}

/**
 * Give the initial connection a short window at startup so the first API
 * request does not fall back to memory and then switch counters to Redis.
 * Returns false (and lets the middleware fail open) if Redis is unreachable.
 */
export async function waitForRedisReady(timeoutMs = 1500): Promise<boolean> {
  const redis = getRedis();
  if (!redis) return false;
  if (redis.status === 'ready') return true;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (ready: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      redis.off('ready', onReady);
      redis.off('error', onError);
      resolve(ready);
    };
    const onReady = () => finish(true);
    const onError = () => finish(false);
    const timer = setTimeout(() => finish(false), timeoutMs);
    redis.once('ready', onReady);
    redis.once('error', onError);
  });
}

export async function closeRedis(): Promise<void> {
  if (!client) return;
  const active = client;
  client = null;
  await active.quit().catch(() => active.disconnect());
}
