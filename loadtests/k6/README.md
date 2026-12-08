# k6 load tests

Modular, typed k6 suite for the Testify / go-quiz stack (Bun + Hono API,
Postgres, Redis rate limiting, Better Auth cookie sessions, Next.js web app).

Requires **k6 >= 1.4** (native TypeScript support). Everything here is `.ts`;
k6 strips types itself, and `bun run load:typecheck` checks them separately.

---

## 1. Why this shape

The app has a few properties that decide how the suite has to be built:

| Property                                                                                                   | Consequence for load testing                                                                                                                                         |
| ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No email/password auth. Google OAuth only (`emailAndPassword: { enabled: false }`)                         | k6 cannot sign in. Sessions are minted out-of-band by Better Auth's **test-utils** plugin and reused as `Cookie` headers.                                            |
| Guests can read class content with `X-Class-Enrollment-Code`                                               | A large, realistic read-only load test needs **no accounts at all**.                                                                                                 |
| Redis rate limits: 120/min per identity, 300/min per IP, 2000/min overall; auth 30/min; submit 10/min/user | A single k6 host shares one IP. Throughput runs must either disable limits on the target or stay under the IP bucket; a separate journey _proves_ the limiter works. |
| Exactly one active attempt; `EXAM_MAX_ATTEMPTS` (default 3) graded attempts per student                    | Student load must be spread over many accounts, and a legitimate `409` must not be counted as a failure.                                                             |
| API binds `127.0.0.1:8000`; nginx is the only public entry                                                 | Run k6 on the API host, or point `K6_ENV=staging/production` at the proxy.                                                                                           |
| JSON envelope `{ success, data }`, binary/CSV endpoints                                                    | One JSON client with envelope checks; a separate raw client for CSV/HTML.                                                                                            |

So the suite separates **profiles** (traffic shape) from **journeys** (user
flows) and keeps authentication, payloads, checks and metrics in shared libs.

---

## 2. Layout

```
loadtests/k6/
├── main.ts                  # entrypoint: options + dataset injection
├── config/
│   ├── environments.ts      # local / staging / production presets + overrides
│   ├── profiles.ts          # smoke, load, stress, spike, soak, rate-limit
│   ├── thresholds.ts        # SLOs per profile
│   └── options.ts           # env -> k6 Options
├── lib/
│   ├── api.ts               # typed HTTP client, envelope checks, metrics
│   ├── auth.ts              # session picking + guest enrollment header
│   ├── checks.ts            # shape assertions, case-insensitive headers
│   ├── dataset.ts           # provisioned fixtures/sessions singleton
│   ├── flows.ts             # start-or-resume attempt flow
│   ├── journey.ts           # runJourney / think / pace
│   ├── metrics.ts           # custom trends, counters, rates
│   ├── payloads.ts          # attempt + answer payload builders
│   └── summary.ts           # end-of-test summary + JSON report
├── journeys/
│   ├── public.ts            # anonymous discovery
│   ├── guest.ts             # enrollment-code learning traffic
│   ├── student.ts           # start -> autosave -> submit -> report
│   ├── admin.ts             # dashboard, analytics, CSV export
│   ├── web.ts               # Next.js SSR pages
│   └── rate-limit.ts        # asserts the 429 contract
├── scripts/
│   ├── provision.ts         # fixtures + cookie sessions (reuses API test helpers)
│   └── run.sh               # profile/journey runner
├── data/
│   ├── local.example.json   # placeholder shape (committed)
│   └── local.json           # generated, gitignored
└── reports/                 # generated, gitignored
```

---

## 3. First run

```bash
# 1. Install k6 (>= 1.4), e.g. Debian/Ubuntu:
sudo gpg -k
sudo gpg --no-default-keyring --keyring /usr/share/keyrings/k6-archive-keyring.gpg \
  --keyserver hkp://keyserver.ubuntu.com:80 --recv-keys C5AD17C747E3415A3642D57D77C6C491D6AC1D69
echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] https://dl.k6.io/deb stable main" \
  | sudo tee /etc/apt/sources.list.d/k6.list
sudo apt update && sudo apt install k6

# 2. Start the stack (API on :8000, web on :3000)
bun run dev

# 3. Provision a disposable dataset (creates users + one enrollment code)
cp apps/api/.env.example apps/api/.env    # once, then fill in DATABASE_URL etc.
bun run load:provision -- --students 60   # add --seed only on an EMPTY dev database

# 4. Smoke test
bun run load:smoke
```

`load:provision` loads `apps/api/.env` (the same file the API and deploy use)
and writes `data/local.json` with fixture ids and one cookie session per account. It reuses `apps/api/tests/helpers/{integration,seed}.ts`,
so it needs the same things the integration suite needs: `NODE_ENV=test` (for
Better Auth test-utils), `DATABASE_URL` for the **same** database the API uses,
and a healthy API.

**Never provision against production.** It creates users and activates the dev
midterm. Use a cloned or disposable database.

Clean up with:

```bash
bun run load:teardown
```

---

## 4. Running

```bash
bun run load:smoke        # one VU per mixed journey, 30s
bun run load:test         # ramp to 10 VUs, hold 5m, ramp down
bun run load:stress       # ramp to 20 then 40 VUs
bun run load:soak         # 5 VUs for 30m
bun run load:rate-limit   # 20 req/s until the limiter returns 429

# direct, with overrides
loadtests/k6/scripts/run.sh load guest
TARGET_VUS=25 DURATION=10m loadtests/k6/scripts/run.sh soak mixed
K6_ENV=staging loadtests/k6/scripts/run.sh smoke mixed
```

### Environment variables

| Variable                  | Default               | Meaning                                                                                |
| ------------------------- | --------------------- | -------------------------------------------------------------------------------------- |
| `K6_ENV`                  | `local`               | `local`, `staging`, `production` preset                                                |
| `PROFILE`                 | `smoke`               | `smoke`, `load`, `stress`, `spike`, `soak`, `rate-limit`                               |
| `JOURNEY`                 | `mixed`               | `public`, `guest`, `student`, `admin`, `web`, `rate-limit`, `mixed`                    |
| `API_BASE_URL`            | preset                | API origin (direct `:8000` or proxy origin)                                            |
| `WEB_BASE_URL`            | preset                | Next.js origin                                                                         |
| `ORIGIN`                  | preset                | `Origin` header (Better Auth CSRF + CORS trust it)                                     |
| `DATA_FILE`               | `./data/local.json`   | Provisioned dataset (run.sh makes it absolute)                                         |
| `TARGET_VUS`              | `10`                  | Peak VUs for load/stress/spike/soak                                                    |
| `DURATION`                | profile               | Override a profile's duration                                                          |
| `THINK_TIME`              | `1`                   | Seconds of think time between steps                                                    |
| `PACE_STUDENT`            | `6`                   | Seconds between student submits                                                        |
| `QUESTIONS`               | `5`                   | Questions per started attempt                                                          |
| `RATE`                    | `20`                  | arrival rate for the `rate-limit` profile                                              |
| `READ_ONLY`               | unset                 | `true` blocks every non-GET request at the HTTP client, regardless of other flags      |
| `RATE_LIMIT_MODE`         | `on`                  | `off` when the target disables limits                                                  |
| `MAX_VUS_CEILING`         | `200`                 | Hard cap on `TARGET_VUS`, capacity steps and arrival-rate VUs                          |
| `ABORT_ON_FAIL`           | `true`                | Abort a run when failures exceed 5% or any 5xx appears (off for capacity/stress/spike) |
| `PRODUCTION_HOSTS`        | `go-quiz.duckdns.org` | Comma-separated hosts treated as production                                            |
| `ALLOW_PRODUCTION_WRITES` | unset                 | Unlock write/sensitive journeys on a production-like host                              |
| `ALLOW_TARGET_MISMATCH`   | unset                 | Allow writing with a dataset provisioned elsewhere                                     |
| `TEST_ID`                 | `go-quiz-loadtest`    | Tag for correlating runs                                                               |

---

## 5. Profiles and thresholds

| Profile      | Shape                                 | Use                                   |
| ------------ | ------------------------------------- | ------------------------------------- |
| `smoke`      | 1 VU per journey (5 for `mixed`), 30s | PR gate: correctness of every journey |
| `load`       | ramp to 10, hold 5m                   | expected peak                         |
| `stress`     | 20 then 40 VUs                        | find the knee                         |
| `spike`      | 1 → 30 VUs in 10s                     | cold-cache / reconnect behaviour      |
| `soak`       | 5 VUs, 30m                            | leaks, Redis growth, pool exhaustion  |
| `capacity`   | 5 → 10 → 20 → 40 → 80 VUs, 2m each    | how much load can it handle           |
| `rate-limit` | 20 req/s                              | asserts 429 semantics                 |

Thresholds (`config/thresholds.ts`):

- `http_req_failed < 1%` — expected 4xx are declared per request with
  `http.expectedStatuses()`, so 401/403/409 do not inflate this.
- `checks > 99%`, `journey_failed < 1%`
- `api_error_total < 1` — no 5xx at all
- `p(95) < 800ms`, `p(99) < 1500ms` (relaxed for stress/spike/soak)
- `rate_limited_total > 0` — only in the `rate-limit` journey

Per-route latency is available as `endpoint_duration_ms{endpoint:...}`. Add a
threshold after the first real run once you know the baseline, for example:

```ts
thresholds['endpoint_duration_ms{endpoint:/api/quiz/practice}'] = ['p(95)<400'];
```

---

## 6. Rate limiting is the first thing to get wrong

All k6 VUs share one client IP, so the API's **per-IP 300/min** bucket applies
to the whole test. A 10-VU run easily produces 300 requests/minute and starts
returning 429s that look like failures.

For throughput and latency measurements, run the target with limits disabled:

```bash
RATE_LIMIT_ENABLED=false bun run dev
RATE_LIMIT_MODE=off TARGET_VUS=20 loadtests/k6/scripts/run.sh load mixed
```

Keep a separate run **with** limits on to validate the limiter itself:

```bash
bun run load:rate-limit
```

The `rate-limit` journey asserts `429`, `Retry-After`, `RateLimit-Limit`,
`RateLimit-Remaining: 0` and `error.code === 'RATE_LIMITED'`, and its threshold
requires at least one 429 to have happened. If the target disables limits, that
test fails by design.

If Redis is unavailable, the API falls back to per-process memory counters
unless `RATE_LIMIT_FAIL_OPEN=false`; with multiple API processes the effective
limit is per process, which is worth testing separately.

---

## 7. Authentication and attempt quotas

`scripts/provision.ts` creates N students in one class and writes their cookie
headers. The student journey picks a different account per VU/iteration, so
per-user quotas are not hit by one account.

Capacity is `students × EXAM_MAX_ATTEMPTS` (default `3`). When an account runs
out, `start` returns 409; the journey detects that and falls back to read-only
traffic rather than marking it a failure. For long runs, size the dataset:

```
students >= peak_VUs × iterations_per_VU × 1.2 / EXAM_MAX_ATTEMPTS
```

Sessions expire after 7 days (Better Auth `expiresIn`); re-run
`bun run load:provision` (or `--teardown` first) for old datasets.

`admin` traffic uses the bootstrap admin session from `ADMIN_BOOTSTRAP_EMAILS`.

---

## 8. Adding a journey

1. Create `journeys/<name>.ts` exporting `export function <name>Journey(): boolean`.
2. Wrap the body in `runJourney('<name>', () => { ... })` and return
   `allPassed(...)` of the request results.
3. Register the name in `config/profiles.ts` (`JourneyName`, `JOURNEY_EXEC`,
   and `MIX_WEIGHTS` if it belongs in `mixed`).
4. Re-export it from `journeys/index.ts` and `main.ts`.
5. Add thresholds in `config/thresholds.ts` if it needs its own SLO.

Rules that keep results meaningful:

- Declare every legitimate status in `expectedStatus` — never accept `500`.
- Do not call `/api/enrollment/verify` for guest reads; it consumes a use and
  is IP-limited. Use the header instead.
- Do not accept `429` as "expected" in throughput journeys; that hides the
  limiter. Only the dedicated rate-limit journey expects it.

---

## 9. CI

Provisioning needs database access, and sessions expire, so the reliable setup
is to run k6 **on the staging host** (or a CI runner with a tunnel to it) after
provisioning. A minimal manual workflow:

```yaml
name: Load test (manual)
on:
  workflow_dispatch:
    inputs:
      profile: { default: smoke }
      journey: { default: mixed }
jobs:
  k6:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: grafana/setup-k6-action@v1
      - run: |
          cd loadtests/k6
          mkdir -p reports
          k6 run \
            -e PROFILE=${{ inputs.profile }} \
            -e JOURNEY=${{ inputs.journey }} \
            -e K6_ENV=staging \
            -e DATA_FILE=$PWD/data/local.json \
            main.ts
```

Commit or upload `data/local.json` as a short-lived secret artifact only if the
runner cannot provision itself; it contains live session cookies. Prefer
running on the host.

Artifacts: `reports/summary.json` (threshold failures + metric snapshot) and
k6's exit code (non-zero when any threshold fails).

---

## 11. Data safety

**Yes, the suite can change your data.** Be deliberate about where you point it.

### What mutates what

| Action                                         | Effect on the target database                                                                                                                           |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `JOURNEY=public`, `guest`, `web`, `rate-limit` | Read-only. No rows created. Heavy reads and rate-limit budget are still consumed.                                                                       |
| `JOURNEY=student` (also part of `mixed`)       | Creates attempts, draft answers and graded submissions for the provisioned accounts; consumes their `EXAM_MAX_ATTEMPTS`.                                |
| `JOURNEY=admin`                                | Read-only, but enumerates users and exports CSV. Gated like a write.                                                                                    |
| `provision.ts`                                 | Creates Better Auth users, `public.profiles` rows and an enrollment code.                                                                               |
| `provision.ts --seed`                          | **Mutates catalog**: creates a semester/class/subject/midterm with the midterm **active**, sets chapter and topic weights to 100, inserts 12 questions. |
| `provision.ts --teardown`                      | Deletes the created users and enrollment code. **Does not revert `--seed` catalog changes.**                                                            |

### Guards built in

1. `provision.ts` refuses when `NODE_ENV=production`, and refuses an `https://`
   `APP_URL` unless `--allow-deployed-target` is passed.
2. It refuses a `DATABASE_URL` whose database name does not contain `test` or
   `staging` (`--allow-db-name` overrides). It also warns when the name is
   `testify`, since that production name from `DEPLOY.md` matches "test".
3. It never seeds an existing catalog; `--seed` is required only when the
   database has no classes, and it is opt-in.
4. k6 classifies production by the **resolved URL**, not just `K6_ENV`, so
   `K6_ENV=local API_BASE_URL=https://go-quiz.duckdns.org` is still treated as
   production.
5. `setup()` aborts the whole run when a write journey is about to use a
   dataset provisioned for a different target (`ALLOW_TARGET_MISMATCH=true`
   overrides deliberately).
6. `mixed` traffic is refused on a production-like target unless
   `ALLOW_PRODUCTION_WRITES=true`, because it contains the student write
   journey.
7. `READ_ONLY=true` blocks every non-GET request inside the HTTP client — a
   structural switch, not a per-journey convention. It also overrides
   `ALLOW_PRODUCTION_WRITES`.
8. Concurrency is hard-capped (`MAX_VUS_CEILING`, default 200), so a typo in
   `TARGET_VUS` cannot pin a VPS or exhaust the database pool. Every profile is
   finite by construction; the longest default is `soak` at 30 minutes.
9. Smoke/load/soak/rate-limit runs **abort automatically** once failures pass
   5% or a single 5xx appears (`delayAbortEval: 30s`), instead of hammering a
   target that is already unwell. Capacity/stress/spike keep observing, because
   degradation is the measurement.

### Recommended safe workflow

```bash
# 1. Clone/snapshot the database, or use a dedicated load-test database.
#    Name it unambiguously: testify_loadtest / testify_staging.
# 2. Provision against that database only.
bun run load:provision -- --students 60
# 3. Prove the read path with no writes possible at all.
READ_ONLY=true bun run load:read-only
# 4. Run the write path, then clean up.
bun run load:test
bun run load:teardown
```

Never enable `ALLOW_PRODUCTION_WRITES` on a database you are not prepared to
restore. Nothing in the k6 suite issues `DELETE`, `TRUNCATE` or `DROP`; the only
deletes are the teardown of accounts created by `provision.ts`.

### Production is still a bad idea, even read-only

The rate limiter has a **global 2000 requests/minute** bucket plus a per-IP
bucket. A load generator can push the global bucket over its limit and cause
real students to receive `429`s. Run against staging, or only against
production during a window when that is acceptable, with `JOURNEY=guest` or
`public` and a low `TARGET_VUS`.

---

## 12. Finding capacity (how much load can it handle)

Capacity means: at what offered load does latency or correctness break. Use the
staircase profile, which climbs in steps and holds at each one.

```bash
# 1. True capacity needs limits off, or you only measure the 301st request/minute.
RATE_LIMIT_ENABLED=false bun run dev
RATE_LIMIT_MODE=off bun run load:capacity

# 2. Custom staircase / hold time
CAPACITY_STEPS=10,25,50,100 CAPACITY_STEP_HOLD=3m \
  bun run load:capacity

# 3. Isolate a read path (guest journey is the realistic public mix)
bun run load:capacity
JOURNEY=public TARGET_VUS=10 bash loadtests/k6/scripts/run.sh capacity public

# 4. The write path has its own ceiling (attempts + grading)
JOURNEY=student bash loadtests/k6/scripts/run.sh capacity student
```

### Reading the result

`reports/summary.json` and the console summary give you the numbers that answer
the question:

| Metric                               | What it tells you                                                   |
| ------------------------------------ | ------------------------------------------------------------------- |
| `http_reqs.rate`                     | **Requests/second actually served** — compare with what you offered |
| `http_req_duration.p(95)` / `p(99)`  | Latency at that step; the knee is where p95 climbs sharply          |
| `http_req_failed.rate`               | Correctness; any rise means you are past capacity                   |
| `checks.rate`                        | Shape/envelope failures, including 403/409 storms                   |
| `rate_limited_total`                 | Non-zero means you measured the limiter, not the app                |
| `api_error_total`                    | 5xx / pool exhaustion                                               |
| `endpoint_duration_ms{endpoint:...}` | Which route breaks first                                            |

How to interpret the staircase:

- Steps are VUs, and each iteration issues several requests. If the guest
  journey makes ~8 requests per iteration, 20 VUs with a 1s think time is
  roughly 80–120 req/s offered.
- The **knee** is the last step where p95 stays under 800 ms and
  `http_req_failed` stays under 1%. The next step is your ceiling.
- Thresholds failing during a capacity run is the _expected output_, not a bug.
  k6 exits non-zero; read which threshold broke first.
- A flat `http_reqs.rate` while `TARGET` climbs means the server saturated.
- Rising 5xx with flat latency usually means connection-pool exhaustion
  (`DATABASE_POOL_MAX`, default 10) — check Postgres `pg_stat_activity`.
- Rising 429 means the limiter engaged: rerun with limits off to see the real
  capacity, then size `RATE_LIMIT_MAX`/`IP_MAX` from that number.

Caveats: if k6 runs on the same host as the API, its CPU competes with the app
and the result is pessimistic. Run the generator elsewhere, or accept a lower
bound. Also watch Postgres and Redis — the first bottleneck is usually one of
them, not Bun.

---

## 13. Route coverage

Covered by the load journeys (read paths + the student write path):

| Area                      | Routes                                                                                                                                                                                                                                                                                              |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public                    | `GET /health`, `GET /api/catalog/semesters`, `GET /api/catalog/classes` (+ semester filter)                                                                                                                                                                                                         |
| Guest (enrollment header) | `subjects`, `subjects/:id/tree`, `chapters`, `topics`, `questions`, `chapters/:id/content`, `assignments/mine`, `midterms`, `quiz/blueprint`, `quiz/practice`                                                                                                                                       |
| Student                   | `POST /api/attempts`, `GET /attempts/active`, `/my`, `/:id`, `PUT /:id/progress`, `POST /:id/submit`, `GET /analytics/me/report`, `/me/progress`                                                                                                                                                    |
| Admin                     | `auth/me`, `auth/users`, `auth/users/blocked`, `analytics/overview`, `/students`, `/students/:id/report`, `/progress`, `/attempts`, `/attempts?page`, `/attempts/:id`, `/export.csv`, `admin/settings`, `quiz/admin/stats`, `catalog/assignments`, `catalog/chapters/all`, `admin/enrollment-codes` |
| Web                       | `GET /`, `/practice`, `/subjects` (SSR/TTFB)                                                                                                                                                                                                                                                        |
| Limiter                   | `GET /api/catalog/classes` until `429`, then asserts the contract                                                                                                                                                                                                                                   |

Provisioning-only (not load traffic): `POST /api/admin/enrollment-codes` and the
catalog reads used to resolve fixture ids.

**Not covered, on purpose** — these are functional tests, not load tests, and
most would fight the data model or quotas:

| Route                                                                                                                                          | Why                                                                                                           |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `POST /api/enrollment/verify`, `POST /api/enrollment/join`                                                                                     | Consumes one use of the code and is IP-limited; load-testing it burns quota. Covered by `enrollment.test.ts`. |
| `POST /api/attempts/:id/abandon`, `analytics/attempts/:id/extend                                                                               | void                                                                                                          | review` | State mutations with no read throughput value; covered by integration tests. |
| `PATCH /api/catalog/me/classroom`                                                                                                              | One-shot per account and would corrupt the provisioned cohort.                                                |
| All admin catalog writes (`semesters`, `classes`, `subjects`, `chapters`, `topics`, `questions`, `import`, uploads, `assignments`, `midterms`) | Destructive, unbounded data growth, and multipart upload throughput is a separate concern.                    |
| `PATCH /api/admin/settings`                                                                                                                    | Changes global limits mid-run and invalidates thresholds.                                                     |
| `POST /api/auth/logout`                                                                                                                        | Revokes the VU's cookie and breaks the rest of the run.                                                       |
| Better Auth catch-all (`sign-in/social`, `callback`, `get-session`)                                                                            | Google OAuth needs a browser; sessions are provisioned instead.                                               |
| `GET /api/catalog/content/signed`, `/content/:id/download`                                                                                     | Needs seeded binary content and a capability token; add a journey if download latency matters.                |

---

## 14. Known limits

- k6 cannot complete Google OAuth, so real Google login latency is not covered.
- File uploads (`multipart/form-data`, 10 MB / 60 MB zip) are not exercised;
  they are admin-only and rare. Add a separate journey with `http.file()` if
  upload throughput matters.
- The `web` journey measures SSR/TTFB only; it does not execute client-side JS
  (use `k6/browser` for that).
