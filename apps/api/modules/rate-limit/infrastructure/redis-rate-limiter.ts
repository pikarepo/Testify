import { getRedis } from '../../../lib/redis';
import type { RateLimiter, RateLimitResult } from '../application/ports/rate-limiter';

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

export class RedisRateLimiter implements RateLimiter {
  async consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
    const redis = getRedis();
    if (!redis) throw new Error('Redis is not configured.');

    const now = Date.now();
    const member = `${now}:${crypto.randomUUID()}`;
    const raw = await redis.eval(
      SLIDING_WINDOW_SCRIPT,
      1,
      key,
      String(now),
      String(windowMs),
      String(limit),
      member,
    );

    const values = (raw as Array<number | string>).map(Number);
    return {
      allowed: values[0] === 1,
      remaining: Number.isFinite(values[1]) ? Number(values[1]) : 0,
      retryAfterMs: Number.isFinite(values[2]) ? Number(values[2]) : 0,
    };
  }
}
