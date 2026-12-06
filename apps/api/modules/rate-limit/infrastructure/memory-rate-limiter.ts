import type { RateLimiter, RateLimitResult } from '../application/ports/rate-limiter';

/**
 * Per-process fallback used when Redis is absent or unavailable. Counters are
 * not shared across instances and are capped so a long-running process with
 * many distinct IPs cannot grow the map without bound.
 */
export class MemoryRateLimiter implements RateLimiter {
  private readonly hits = new Map<string, number[]>();

  async consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
    const now = Date.now();
    const cutoff = now - windowMs;
    const timestamps = (this.hits.get(key) ?? []).filter((timestamp) => timestamp > cutoff);

    if (timestamps.length >= limit) {
      this.hits.set(key, timestamps);
      return {
        allowed: false,
        remaining: 0,
        retryAfterMs: Math.max(1, (timestamps[0] ?? now) + windowMs - now),
      };
    }

    timestamps.push(now);
    this.hits.set(key, timestamps);

    if (this.hits.size > 10_000) {
      for (const [entryKey, entryHits] of this.hits) {
        const live = entryHits.filter((timestamp) => timestamp > cutoff);
        if (live.length === 0) this.hits.delete(entryKey);
        else this.hits.set(entryKey, live);
      }
    }

    return { allowed: true, remaining: limit - timestamps.length, retryAfterMs: 0 };
  }
}
