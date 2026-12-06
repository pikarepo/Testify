# 05 — Redis Call Sites and Configuration

## Summary

Redis has **one purpose**: the API rate limiter. There is no Redis cache, session store, queue, pub/sub, lock, or analytics buffer.

| Call site | Path:line | Purpose |
|---|---|---|
| Shared client factory | `apps/api/lib/redis.ts:12-38` | Lazy `ioredis` connection |
| Startup readiness probe | `apps/api/lib/redis.ts:49-70`, called `apps/api/index.ts:39` | Wait up to 1.5 s for `ready` |
| Graceful shutdown | `apps/api/lib/redis.ts:72-77` | `quit()` / `disconnect()` |
| Config check | `apps/api/lib/env.ts:48`, `apps/api/index.ts:90` | `REDIS_URL` present |
| Atomic sliding window | `apps/api/middleware/rate-limit.ts:57-68`, `:116-130` | Lua `ZREMRANGEBYSCORE`/`ZCARD`/`ZADD`/`PEXPIRE` |
| Three buckets per request | `apps/api/middleware/rate-limit.ts:203-216` | policy + per-IP + overall |
| Memory fallback | `apps/api/middleware/rate-limit.ts:70-103`, `:156-176` | Per-process `Map` |
| Health flag | `apps/api/index.ts:90` | `redisConfigured` |

Connection settings (`lib/redis.ts:16-24`):

```ts
lazyConnect: false
maxRetriesPerRequest: 1
enableOfflineQueue: false
connectTimeout: 1500
retryStrategy: (times) => Math.min(times * 200, 2000)
```

`enableOfflineQueue: false` is deliberate: a Redis outage must fail fast into the memory fallback rather than add connection latency to every request.

## Key shape

Prefix defaults to `physics:rl` (`apps/api/lib/env.ts:50`).

```text
{prefix}:{policy}:{identity}
{prefix}:per-ip:ip:{client-ip}
{prefix}:overall:all
```

- `identity` is the authenticated profile id, otherwise `ip:{client-ip}`.
- `clientIp` honors `X-Forwarded-For` only when `TRUST_PROXY=true` (`rate-limit.ts:139-155`).
- The sorted-set member is `{now}:{randomUUID}`; score is the millisecond timestamp.
- Every accepted request writes one member to each of the three buckets.
- TTL is refreshed to the window on every accepted request.
- A rejected request does not insert a member.

## Applied policies

Discovered call sites:

```text
apps/api/index.ts:101,109                         API-wide policy + auth policy
apps/api/modules/catalog/presentation/catalog.routes.ts:38,56
apps/api/modules/enrollment/presentation/enrollment.routes.ts:16,29
apps/api/modules/attempt/presentation/attempt.routes.ts:22
apps/api/modules/quiz/presentation/quiz.routes.ts:20
```

The policy `name` is part of the Redis key. Do not rename policies during migration unless the old keys are allowed to expire; renaming resets every counter.

Defaults (`apps/api/lib/env.ts:51-58`), overridable by `security_settings`:

| Setting | Default |
|---|---:|
| Enabled | true |
| Window | 60,000 ms |
| Per-identity max | 120 |
| Per-IP max | 300 |
| Overall max | 2,000 |
| Auth max | 30 |
| Submit max | 10 |
| Fail open | true |

The admin settings table (`security_settings`, singleton) is loaded at startup, after every save, and every 30 seconds; see `06` of the API README and `apps/api/lib/security-settings.ts`.

## Failure behavior

- No `REDIS_URL`: every request uses the per-process memory window.
- Redis error: if `RATE_LIMIT_FAIL_OPEN !== 'false'`, fall back to memory and warn once; otherwise return `503 RATE_LIMIT_UNAVAILABLE`.
- Memory fallback is capped at 10,000 distinct keys and prunes expired entries (`rate-limit.ts:86-99`).
- Memory counters are not shared across API instances. A multi-instance deployment without Redis has weaker, per-instance limits.
- `waitForRedisReady` prevents the first request from using memory and then switching to Redis mid-window; if Redis is unreachable it returns false and the middleware continues with the fallback.

## Self-hosted Redis requirements

- One Redis instance reachable over `REDIS_URL`.
- No persistence is required; rate-limit keys are ephemeral and TTL-bound. Disable RDB/AOF if the instance is dedicated.
- Recommended memory policy: **256 MB, `noeviction`**.
  - `noeviction` is safer for a rate limiter: evicting active counters under memory pressure silently weakens limits.
  - The keys expire, so steady-state memory is bounded by active identities × three buckets × window.
  - Pair `noeviction` with monitoring; when full, writes fail and the middleware falls back or returns 503 depending on `RATE_LIMIT_FAIL_OPEN`.
- If the deployment uses `allkeys-lru`, document that active counters can be evicted and limits can be bypassed under pressure.
- Do not enable `appendonly` for this workload; it adds I/O without a recovery requirement.

## Migration impact

- No application code change is required beyond pointing `REDIS_URL` at the new instance.
- Keep the `physics:rl` prefix and policy names to avoid a counter reset during cutover.
- The Lua script uses only standard Redis commands (`ZREMRANGEBYSCORE`, `ZCARD`, `ZADD`, `PEXPIRE`, `ZRANGE`); it is compatible with Redis 6/7 and Valkey.
- If Redis is replaced with a non-Redis store, the Lua script and sorted-set semantics must be rewritten; do not pretend a generic cache is compatible.

## Verification

```bash
redis-cli -u "$REDIS_URL" PING
redis-cli -u "$REDIS_URL" CONFIG GET maxmemory maxmemory-policy
redis-cli -u "$REDIS_URL" --scan --pattern 'physics:rl:*' | head
```

Expected: `PONG`, `maxmemory 268435456`, `maxmemory-policy noeviction`, and keys only under the rate-limit prefix.
