export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

/**
 * One sliding-window counter. The caller decides which buckets to consume
 * (policy, per-IP, overall); the adapter only answers "is this key under the
 * limit right now?".
 */
export interface RateLimiter {
  consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult>;
}
