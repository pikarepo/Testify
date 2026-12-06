# Execution Prompt — Supabase → Self-Hosted Migration for Testify

One-line summary: migrate Testify from Supabase Postgres/Auth/Storage to self-hosted Postgres, Better Auth with httpOnly cookies, local filesystem storage, and the existing Redis rate limiter, without changing the API's domain contracts or student/guest behavior.

**Read this file top to bottom before doing anything. This supersedes any generic migration prompt, including any Drizzle-based prompt.**

Audit date: **2026-12-06**. If files have moved since the audit, trust the repository over this prompt and flag the discrepancy in `migration/15-execution-report.md`.

---

## 2. Locked User Decisions

### Resolved decision table

| # | Decision | Resolution |
|---|---|---|
| 1 | Schema reconciliation | **A** — baseline live schema, add corrective forward migrations |
| 2 | Auth identity strategy | **A** — Better Auth with preserved profile UUIDs; no FK updates |
| 3 | Database access layer | **A** — `pg` Pool + hand-written SQL in infrastructure repositories. **No app-level ORM.** Better Auth's internal Kysely is an accepted transitive dependency (2026-12-06). |
| 4 | Redis memory policy | **A** — 256 MB, `noeviction` |
| 5 | Authorization source | **A** — DB lookup per request |
| 6 | Storage backend | **A** — local filesystem behind `ContentStorage` |
| 7 | Cutover mode | **A** — maintenance window |

### Additional constraints (verbatim)

> (A) Auth transport migration — the frontend currently uses localStorage bearer tokens
> (`physics-test-session`). Switch to Better Auth httpOnly cookies. Update the fetch wrapper
> to `credentials:'include'`. Update every test fixture that mocks bearer tokens. Do not
> support both modes simultaneously.
>
> (B) `catalog.repository.ts` (1,407 lines, 51 PostgREST sites) must be split into per-aggregate
> repositories before any phase gate passes. No repository file over 200 lines. If splitting
> reveals aggregates the domain model doesn't cover, stop and ask.
>
> (C) `submit_attempt` must remain a PostgreSQL function. Expose it via
> `application/ports/AttemptSubmission.ts`; infrastructure repository calls the RPC. Do not
> inline grading logic into TypeScript.
>
> (D) Before Phase 0 begins, run the `pg_policies` and `pg_trigger` queries in
> `migration/10-risks.md` §3 against the LIVE Supabase database. If the
> 'Users can insert own profile' policy exists AND no BEFORE INSERT trigger pins `role`,
> STOP and report — this is a live vulnerability, not a migration issue.
>
> (E) The earlier generic prompt mentioned Drizzle. Ignore that. Decision 3A is `pg` + hand-written
> SQL. No app-level ORM: no direct Drizzle/Prisma/Kysely dependency and no ORM import in
> domain/application. Better Auth 1.7.29 bundles Kysely internally; that transitive dependency
> is accepted (user decision, 2026-12-06), but app code must not import it.
>
> (F) Preserve the existing auth middleware's behaviour parity for request-lifetime context:
> anywhere the current code reads `auth.getUser()` per request, the new middleware must
> populate the same context object shape so application services don't need to change.

**These are locked. Do not re-ask the user. If a phase requires deviating from any decision above, STOP and report before proceeding.**

Note on constraint (D): `migration/10-risks.md` risk #3 documents the condition and the expected stop, but the audit file does not contain a literal SQL block. The two queries are reproduced in Phase 0 so the fresh agent can run them without guessing.

---

## 3. Code Style Contract (repo-adjusted)

### Actual layer tree

There is **no `apps/api/src`**. Use these real paths:

```text
packages/domain
  modules/attempt/                  attempt.aggregate.ts, ports/i-attempt-repository.ts
  modules/quiz/                     question-selection.ts, ports/i-question-repository.ts
  modules/profile/                  profile.types.ts, ports/i-profile-repository.ts
  modules/analytics/                analytics.report.ts, ports/i-response-repository.ts
  modules/progress/                 progress.report.ts
  value-objects/score.vo.ts
  errors/app-error.ts

packages/shared
  request-dtos/                     Zod DTOs, catalog types

packages/frontend
  adapters/auth/                    auth-adapter.web.ts, registry, interface
  lib/http-client.ts                fetch wrapper, bearer token, refresh
  modules/<module>/                 services + React Query hooks

apps/api
  index.ts                          Hono app, health, startup
  composition-root.ts               the only wiring point
  core/http/app-env.ts              Hono context variables
  middleware/                       auth, admin, class access, rate limit, blocklist
  lib/                              env, pg pool, errors, settings cache
  modules/<module>/
    <module>.module.ts
    application/                    use cases and application ports
    infrastructure/                 pg SQL, Better Auth, storage, Redis
    presentation/                   routes + controllers
  tests/                            unit + live integration
```

The intended direction is:

```text
presentation → application → domain ports
                    ↑
              infrastructure implements ports
                    ↑
              composition-root wires
```

### The 10 OOP rules

1. Domain has no I/O: no `pg`, `ioredis`, `better-auth`, `@supabase`, HTTP, filesystem, or `process.env`.
2. Application depends on ports, never concrete adapters.
3. Infrastructure implements ports; SQL, auth SDKs, storage, and Redis stay there.
4. Presentation maps transport only; controllers do not build SQL or sessions.
5. `apps/api/composition-root.ts` is the only wiring point.
6. Constructor injection; no hidden `new Repository()` inside a use case.
7. Aggregates enforce invariants; routes and SQL strings do not.
8. Value objects are immutable.
9. Translate adapter errors at the boundary; never leak raw DB messages.
10. One reason to change per class; split before adding a driver.

### Forbidden patterns

| Forbidden | Why | Current example |
|---|---|---|
| `pg`, `ioredis`, `better-auth`, `@supabase` in domain/application | Breaks dependency direction and the integrity gate | `catalog.app.service.ts:26` |
| Application importing `../infrastructure/*` | Couples use cases to adapters | `catalog.app.service.ts:28-40` |
| Application constructing repositories by default | Hidden wiring, untestable | `catalog.app.service.ts:102-104` |
| SQL or session logic in controllers | Authorization and invariants leak into transport | none found |
| Raw DB errors returned to clients | Leaks schema | correctly handled by `failOnDbError` |
| Editing applied migrations | Destroys checksum history | forbidden by `supabase/rules.md` |
| New global mutable singletons | Breaks test isolation and shutdown | existing lazy clients are grandfathered |

### File size limits

- **No new or substantially rewritten backend file over 200 lines.**
- **No new class over 150 lines.**
- **No repository file over 200 lines.**
- Constraint (B) applies to every repository, not only `catalog.repository.ts`.
- Existing untouched files are grandfathered and must be listed in `migration/15-execution-report.md` with their line counts. Do not refactor the 3,525-line `apps/web/components/admin/admin-catalog-view.tsx` during this migration.
- The 1,407-line `catalog.repository.ts` and 758-line `attempt.repository.ts` are not grandfathered; they must be split.

### Architectural integrity gate

Use the real paths. This exact check appears again in Phase 9.

```bash
grep -rnE "drizzle-orm|prisma|kysely|ioredis|better-auth|@supabase" \
  packages/domain \
  apps/api/modules/*/application
```

Must return **empty**. If it returns anything, fix the design; do not silence the grep.

Decision 3A means `pg` is allowed in **infrastructure** and is deliberately **not** in this grep. Do not put `pg` in domain/application; Phase 9 checks that separately.

Baseline at audit time: **2 hits**, both `apps/api/modules/catalog/application/catalog.app.service.ts:26,618`. Record this count in Phase 0 and drive it to zero by Phase 4.

---

## 4. Repo-Specific Notes

### 4.1 Supabase replacement map

| Source | Hits | Target replacement |
|---|---:|---|
| `apps/api/modules/catalog/infrastructure/catalog.repository.ts` | 51 queries + 2 RPC | Split into `infrastructure/repositories/{semester,subject,question,chapter-content,catalog-import}.repository.ts`; `pg` SQL |
| `apps/api/modules/catalog/infrastructure/question-asset.repository.ts` | 9 | `infrastructure/repositories/question-asset.repository.ts`; `pg` |
| `apps/api/modules/catalog/infrastructure/assignment.repository.ts` | 11 | `infrastructure/repositories/assignment.repository.ts`; `pg` |
| `apps/api/modules/catalog/infrastructure/midterm.repository.ts` | 7 | `infrastructure/repositories/midterm.repository.ts`; `pg` |
| `apps/api/modules/catalog/infrastructure/content-storage.ts` | 6 storage methods | `infrastructure/storage/local-content-storage.ts` |
| `apps/api/modules/attempt/infrastructure/attempt.repository.ts` | 15 queries + 1 RPC | Split into `infrastructure/repositories/attempt-write.repository.ts` and `attempt-query.repository.ts`; `pg` |
| `apps/api/modules/auth/infrastructure/profile.repository.ts` | 10 | `infrastructure/postgres-profile.repository.ts`; `pg` |
| `apps/api/modules/auth/infrastructure/blocklist.repository.ts` | 3 | `infrastructure/postgres-blocklist.repository.ts`; `pg` |
| `apps/api/modules/auth/infrastructure/supabase-auth.adapter.ts` | 3 auth calls | `infrastructure/better-auth.provider.ts` |
| `apps/api/modules/enrollment/infrastructure/enrollment.repository.ts` | 11 queries + 1 RPC | `infrastructure/postgres-enrollment.repository.ts`; `pg` |
| `apps/api/modules/analytics/infrastructure/response.repository.ts` | 2 | `infrastructure/postgres-response.repository.ts`; `pg` |
| `apps/api/modules/settings/infrastructure/settings.repository.ts` | 3 | `infrastructure/postgres-settings.repository.ts`; `pg` |
| `apps/api/middleware/auth.ts` | 2 | `apps/api/modules/auth/presentation/auth.middleware.ts`; `AuthPort` |
| `apps/api/middleware/refresh-blocklist.ts` | 2 | `apps/api/modules/auth/presentation/refresh-blocklist.middleware.ts` |
| `apps/api/lib/supabase.ts` | 3 | Delete; replace with `apps/api/lib/pg.ts` pool |
| `apps/api/lib/supabase-errors.ts` | 1 | `apps/api/lib/db-errors.ts` |
| `apps/api/modules/catalog/application/catalog.app.service.ts` | 2 | **Must-fix before Phase 3**; inject `ProfileRepository`; no Supabase import |
| `apps/api/tests/*` | 5 | Replace fakes/admin helpers with `pg` + Better Auth test helpers |

**Must-fix before Phase 3:** the two application-layer hits at `catalog.app.service.ts:26,618`. The application must not import Supabase or update `profiles` directly. Move the classroom compare-and-set behind `ProfileRepository.setClassroomIfUnset`.

**Phase 3 responsibility:** the four middleware hits at `apps/api/middleware/auth.ts:9,35` and `apps/api/middleware/refresh-blocklist.ts:5,47`.

**Phase 4 responsibility:** `catalog.repository.ts:1-1407` and its 51 PostgREST sites; constraint (B).

#### Full symbol inventory (143)

Each entry is a real `path:line` from `migration/01-inventory.md`.

### Symbol hits (143)

```text
apps/api/modules/catalog/infrastructure/catalog.repository.ts:16
apps/api/modules/catalog/infrastructure/catalog.repository.ts:191
apps/api/modules/catalog/infrastructure/catalog.repository.ts:427
apps/api/modules/catalog/infrastructure/catalog.repository.ts:441
apps/api/modules/catalog/infrastructure/catalog.repository.ts:457
apps/api/modules/catalog/infrastructure/catalog.repository.ts:484
apps/api/modules/catalog/infrastructure/catalog.repository.ts:495
apps/api/modules/catalog/infrastructure/catalog.repository.ts:501
apps/api/modules/catalog/infrastructure/catalog.repository.ts:510
apps/api/modules/catalog/infrastructure/catalog.repository.ts:530
apps/api/modules/catalog/infrastructure/catalog.repository.ts:541
apps/api/modules/catalog/infrastructure/catalog.repository.ts:546
apps/api/modules/catalog/infrastructure/catalog.repository.ts:558
apps/api/modules/catalog/infrastructure/catalog.repository.ts:566
apps/api/modules/catalog/infrastructure/catalog.repository.ts:577
apps/api/modules/catalog/infrastructure/catalog.repository.ts:587
apps/api/modules/catalog/infrastructure/catalog.repository.ts:597
apps/api/modules/catalog/infrastructure/catalog.repository.ts:608
apps/api/modules/catalog/infrastructure/catalog.repository.ts:617
apps/api/modules/catalog/infrastructure/catalog.repository.ts:627
apps/api/modules/catalog/infrastructure/catalog.repository.ts:642
apps/api/modules/catalog/infrastructure/catalog.repository.ts:653
apps/api/modules/catalog/infrastructure/catalog.repository.ts:658
apps/api/modules/catalog/infrastructure/catalog.repository.ts:665
apps/api/modules/catalog/infrastructure/catalog.repository.ts:679
apps/api/modules/catalog/infrastructure/catalog.repository.ts:707
apps/api/modules/catalog/infrastructure/catalog.repository.ts:728
apps/api/modules/catalog/infrastructure/catalog.repository.ts:751
apps/api/modules/catalog/infrastructure/catalog.repository.ts:777
apps/api/modules/catalog/infrastructure/catalog.repository.ts:788
apps/api/modules/catalog/infrastructure/catalog.repository.ts:809
apps/api/modules/catalog/infrastructure/catalog.repository.ts:840
apps/api/modules/catalog/infrastructure/catalog.repository.ts:864
apps/api/modules/catalog/infrastructure/catalog.repository.ts:890
apps/api/modules/catalog/infrastructure/catalog.repository.ts:901
apps/api/modules/catalog/infrastructure/catalog.repository.ts:910
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1006
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1028
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1054
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1080
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1091
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1101
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1111
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1132
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1168
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1179
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1192
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1223
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1258
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1299
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1327
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1391
apps/api/modules/catalog/infrastructure/question-asset.repository.ts:2
apps/api/modules/catalog/infrastructure/question-asset.repository.ts:97
apps/api/modules/catalog/infrastructure/question-asset.repository.ts:115
apps/api/modules/catalog/infrastructure/question-asset.repository.ts:135
apps/api/modules/catalog/infrastructure/question-asset.repository.ts:156
apps/api/modules/catalog/infrastructure/question-asset.repository.ts:194
apps/api/modules/catalog/infrastructure/question-asset.repository.ts:205
apps/api/modules/catalog/infrastructure/question-asset.repository.ts:212
apps/api/modules/catalog/infrastructure/question-asset.repository.ts:227
apps/api/modules/catalog/infrastructure/question-asset.repository.ts:238
apps/api/modules/catalog/infrastructure/assignment.repository.ts:3
apps/api/modules/catalog/infrastructure/assignment.repository.ts:61
apps/api/modules/catalog/infrastructure/assignment.repository.ts:78
apps/api/modules/catalog/infrastructure/assignment.repository.ts:177
apps/api/modules/catalog/infrastructure/assignment.repository.ts:191
apps/api/modules/catalog/infrastructure/assignment.repository.ts:202
apps/api/modules/catalog/infrastructure/assignment.repository.ts:214
apps/api/modules/catalog/infrastructure/midterm.repository.ts:2
apps/api/modules/catalog/infrastructure/midterm.repository.ts:60
apps/api/modules/catalog/infrastructure/midterm.repository.ts:71
apps/api/modules/catalog/infrastructure/midterm.repository.ts:74
apps/api/modules/catalog/infrastructure/midterm.repository.ts:86
apps/api/modules/catalog/infrastructure/midterm.repository.ts:102
apps/api/modules/catalog/infrastructure/midterm.repository.ts:112
apps/api/modules/catalog/infrastructure/midterm.repository.ts:122
apps/api/modules/catalog/infrastructure/midterm.repository.ts:137
apps/api/modules/catalog/infrastructure/midterm.repository.ts:150
apps/api/modules/catalog/infrastructure/midterm.repository.ts:166
apps/api/modules/catalog/infrastructure/content-storage.ts:2
apps/api/modules/catalog/infrastructure/content-storage.ts:44
apps/api/modules/catalog/infrastructure/content-storage.ts:66
apps/api/modules/catalog/infrastructure/content-storage.ts:87
apps/api/modules/catalog/infrastructure/content-storage.ts:100
apps/api/modules/catalog/infrastructure/content-storage.ts:111
apps/api/modules/catalog/infrastructure/content-storage.ts:119
apps/api/modules/attempt/infrastructure/attempt.repository.ts:17
apps/api/modules/attempt/infrastructure/attempt.repository.ts:20
apps/api/modules/attempt/infrastructure/attempt.repository.ts:266
apps/api/modules/attempt/infrastructure/attempt.repository.ts:405
apps/api/modules/auth/infrastructure/profile.repository.ts:4
apps/api/modules/auth/infrastructure/profile.repository.ts:35
apps/api/modules/auth/infrastructure/profile.repository.ts:49
apps/api/modules/auth/infrastructure/profile.repository.ts:69
apps/api/modules/auth/infrastructure/profile.repository.ts:80
apps/api/modules/auth/infrastructure/profile.repository.ts:93
apps/api/modules/auth/infrastructure/profile.repository.ts:109
apps/api/modules/auth/infrastructure/profile.repository.ts:122
apps/api/modules/auth/infrastructure/profile.repository.ts:148
apps/api/modules/auth/infrastructure/profile.repository.ts:160
apps/api/modules/auth/infrastructure/blocklist.repository.ts:2
apps/api/modules/auth/infrastructure/blocklist.repository.ts:17
apps/api/modules/auth/infrastructure/blocklist.repository.ts:41
apps/api/modules/auth/infrastructure/supabase-auth.adapter.ts:6
apps/api/modules/auth/infrastructure/supabase-auth.adapter.ts:7
apps/api/modules/auth/infrastructure/supabase-auth.adapter.ts:30
apps/api/modules/auth/infrastructure/supabase-auth.adapter.ts:38
apps/api/modules/auth/infrastructure/supabase-auth.adapter.ts:46
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts:2
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts:76
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts:87
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts:99
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts:114
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts:124
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts:138
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts:152
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts:169
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts:200
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts:211
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts:217
apps/api/modules/analytics/infrastructure/response.repository.ts:10
apps/api/modules/analytics/infrastructure/response.repository.ts:78
apps/api/modules/analytics/infrastructure/response.repository.ts:93
apps/api/modules/settings/infrastructure/settings.repository.ts:3
apps/api/modules/settings/infrastructure/settings.repository.ts:46
apps/api/modules/settings/infrastructure/settings.repository.ts:104
apps/api/modules/settings/infrastructure/settings.repository.ts:114
apps/api/modules/catalog/application/catalog.app.service.ts:26
apps/api/modules/catalog/application/catalog.app.service.ts:618
apps/api/middleware/auth.ts:9
apps/api/middleware/auth.ts:35
apps/api/middleware/refresh-blocklist.ts:5
apps/api/middleware/refresh-blocklist.ts:47
apps/api/lib/supabase.ts:2
apps/api/lib/supabase.ts:13
apps/api/lib/supabase.ts:32
apps/api/lib/supabase-errors.ts:1
apps/api/tests/attempt-progress.integration.test.ts:2
apps/api/tests/catalog-type-filter.integration.test.ts:128
apps/api/tests/catalog-type-filter.integration.test.ts:129
apps/api/tests/cors-and-upload-errors.test.ts:54
apps/api/tests/cors-and-upload-errors.test.ts:55
```

#### Full PostgREST inventory (120)

### PostgREST hits (120)

```text
apps/api/modules/catalog/application/catalog.app.service.ts:619
apps/api/modules/catalog/infrastructure/catalog.repository.ts:192
apps/api/modules/catalog/infrastructure/catalog.repository.ts:428
apps/api/modules/catalog/infrastructure/catalog.repository.ts:442
apps/api/modules/catalog/infrastructure/catalog.repository.ts:458
apps/api/modules/catalog/infrastructure/catalog.repository.ts:485
apps/api/modules/catalog/infrastructure/catalog.repository.ts:495
apps/api/modules/catalog/infrastructure/catalog.repository.ts:501
apps/api/modules/catalog/infrastructure/catalog.repository.ts:511
apps/api/modules/catalog/infrastructure/catalog.repository.ts:531
apps/api/modules/catalog/infrastructure/catalog.repository.ts:541
apps/api/modules/catalog/infrastructure/catalog.repository.ts:547
apps/api/modules/catalog/infrastructure/catalog.repository.ts:559
apps/api/modules/catalog/infrastructure/catalog.repository.ts:567
apps/api/modules/catalog/infrastructure/catalog.repository.ts:578
apps/api/modules/catalog/infrastructure/catalog.repository.ts:588
apps/api/modules/catalog/infrastructure/catalog.repository.ts:598
apps/api/modules/catalog/infrastructure/catalog.repository.ts:609
apps/api/modules/catalog/infrastructure/catalog.repository.ts:618
apps/api/modules/catalog/infrastructure/catalog.repository.ts:628
apps/api/modules/catalog/infrastructure/catalog.repository.ts:643
apps/api/modules/catalog/infrastructure/catalog.repository.ts:653
apps/api/modules/catalog/infrastructure/catalog.repository.ts:659
apps/api/modules/catalog/infrastructure/catalog.repository.ts:666
apps/api/modules/catalog/infrastructure/catalog.repository.ts:680
apps/api/modules/catalog/infrastructure/catalog.repository.ts:708
apps/api/modules/catalog/infrastructure/catalog.repository.ts:729
apps/api/modules/catalog/infrastructure/catalog.repository.ts:752
apps/api/modules/catalog/infrastructure/catalog.repository.ts:778
apps/api/modules/catalog/infrastructure/catalog.repository.ts:788
apps/api/modules/catalog/infrastructure/catalog.repository.ts:809
apps/api/modules/catalog/infrastructure/catalog.repository.ts:841
apps/api/modules/catalog/infrastructure/catalog.repository.ts:865
apps/api/modules/catalog/infrastructure/catalog.repository.ts:891
apps/api/modules/catalog/infrastructure/catalog.repository.ts:901
apps/api/modules/catalog/infrastructure/catalog.repository.ts:911
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1006
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1029
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1055
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1081
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1092
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1101
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1112
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1133
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1169
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1180
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1259
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1300
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1333
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1382
apps/api/modules/catalog/infrastructure/question-asset.repository.ts:98
apps/api/modules/catalog/infrastructure/question-asset.repository.ts:116
apps/api/modules/catalog/infrastructure/question-asset.repository.ts:135
apps/api/modules/catalog/infrastructure/question-asset.repository.ts:157
apps/api/modules/catalog/infrastructure/question-asset.repository.ts:195
apps/api/modules/catalog/infrastructure/question-asset.repository.ts:206
apps/api/modules/catalog/infrastructure/question-asset.repository.ts:213
apps/api/modules/catalog/infrastructure/question-asset.repository.ts:228
apps/api/modules/catalog/infrastructure/question-asset.repository.ts:239
apps/api/modules/catalog/infrastructure/assignment.repository.ts:62
apps/api/modules/catalog/infrastructure/assignment.repository.ts:79
apps/api/modules/catalog/infrastructure/assignment.repository.ts:178
apps/api/modules/catalog/infrastructure/assignment.repository.ts:192
apps/api/modules/catalog/infrastructure/assignment.repository.ts:203
apps/api/modules/catalog/infrastructure/assignment.repository.ts:216
apps/api/modules/catalog/infrastructure/assignment.repository.ts:222
apps/api/modules/catalog/infrastructure/assignment.repository.ts:235
apps/api/modules/catalog/infrastructure/assignment.repository.ts:253
apps/api/modules/catalog/infrastructure/assignment.repository.ts:270
apps/api/modules/catalog/infrastructure/assignment.repository.ts:281
apps/api/modules/catalog/infrastructure/midterm.repository.ts:87
apps/api/modules/catalog/infrastructure/midterm.repository.ts:103
apps/api/modules/catalog/infrastructure/midterm.repository.ts:113
apps/api/modules/catalog/infrastructure/midterm.repository.ts:123
apps/api/modules/catalog/infrastructure/midterm.repository.ts:138
apps/api/modules/catalog/infrastructure/midterm.repository.ts:151
apps/api/modules/catalog/infrastructure/midterm.repository.ts:166
apps/api/modules/attempt/infrastructure/attempt.repository.ts:270
apps/api/modules/attempt/infrastructure/attempt.repository.ts:427
apps/api/modules/attempt/infrastructure/attempt.repository.ts:461
apps/api/modules/attempt/infrastructure/attempt.repository.ts:474
apps/api/modules/attempt/infrastructure/attempt.repository.ts:496
apps/api/modules/attempt/infrastructure/attempt.repository.ts:549
apps/api/modules/attempt/infrastructure/attempt.repository.ts:568
apps/api/modules/attempt/infrastructure/attempt.repository.ts:612
apps/api/modules/attempt/infrastructure/attempt.repository.ts:627
apps/api/modules/attempt/infrastructure/attempt.repository.ts:644
apps/api/modules/attempt/infrastructure/attempt.repository.ts:659
apps/api/modules/attempt/infrastructure/attempt.repository.ts:684
apps/api/modules/attempt/infrastructure/attempt.repository.ts:693
apps/api/modules/attempt/infrastructure/attempt.repository.ts:746
apps/api/modules/auth/infrastructure/profile.repository.ts:35
apps/api/modules/auth/infrastructure/profile.repository.ts:50
apps/api/modules/auth/infrastructure/profile.repository.ts:70
apps/api/modules/auth/infrastructure/profile.repository.ts:81
apps/api/modules/auth/infrastructure/profile.repository.ts:94
apps/api/modules/auth/infrastructure/profile.repository.ts:110
apps/api/modules/auth/infrastructure/profile.repository.ts:123
apps/api/modules/auth/infrastructure/profile.repository.ts:149
apps/api/modules/auth/infrastructure/profile.repository.ts:167
apps/api/modules/auth/infrastructure/profile.repository.ts:189
apps/api/modules/auth/infrastructure/blocklist.repository.ts:18
apps/api/modules/auth/infrastructure/blocklist.repository.ts:45
apps/api/modules/auth/infrastructure/blocklist.repository.ts:52
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts:77
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts:88
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts:100
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts:115
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts:125
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts:140
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts:141
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts:153
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts:170
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts:201
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts:211
apps/api/modules/analytics/infrastructure/response.repository.ts:79
apps/api/modules/analytics/infrastructure/response.repository.ts:94
apps/api/modules/settings/infrastructure/settings.repository.ts:47
apps/api/modules/settings/infrastructure/settings.repository.ts:105
apps/api/modules/settings/infrastructure/settings.repository.ts:115
```

#### RPC inventory (5)

```text
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1192
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1223
apps/api/modules/catalog/infrastructure/catalog.repository.ts:1391
apps/api/modules/attempt/infrastructure/attempt.repository.ts:588
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts:217
```

#### Auth inventory (6)

```text
apps/api/middleware/auth.ts:35
apps/api/middleware/refresh-blocklist.ts:48
apps/api/modules/auth/infrastructure/supabase-auth.adapter.ts:30
apps/api/modules/auth/infrastructure/supabase-auth.adapter.ts:38
apps/api/modules/auth/infrastructure/supabase-auth.adapter.ts:46
apps/api/modules/auth/infrastructure/profile.repository.ts:170
```

#### Storage inventory (14)

```text
apps/api/modules/catalog/infrastructure/content-storage.ts:44
apps/api/modules/catalog/infrastructure/content-storage.ts:45
apps/api/modules/catalog/infrastructure/content-storage.ts:46
apps/api/modules/catalog/infrastructure/content-storage.ts:66
apps/api/modules/catalog/infrastructure/content-storage.ts:68
apps/api/modules/catalog/infrastructure/content-storage.ts:87
apps/api/modules/catalog/infrastructure/content-storage.ts:89
apps/api/modules/catalog/infrastructure/content-storage.ts:100
apps/api/modules/catalog/infrastructure/content-storage.ts:101
apps/api/modules/catalog/infrastructure/content-storage.ts:102
apps/api/modules/catalog/infrastructure/content-storage.ts:111
apps/api/modules/catalog/infrastructure/content-storage.ts:112
apps/api/modules/catalog/infrastructure/content-storage.ts:113
apps/api/modules/catalog/infrastructure/content-storage.ts:119
```

### 4.2 Schema drift register

| Drift | Live value | Migration intent | Correction |
|---|---|---|---|
| `profiles.role` | `text default 'user'` | `user_role default 'student'` | `SET DEFAULT 'student'`, backfill `user`→`student`, add check `student|admin` |
| `profiles.email` | nullable | `not null` | Verify no nulls, then `SET NOT NULL` |
| `profiles.created_at` | `timestamp without time zone` | `timestamptz` | `TYPE timestamptz USING created_at AT TIME ZONE 'UTC'` |
| `last_login` | present live | absent in migrations | Keep only if approved; otherwise drop after explicit confirmation |
| `is_blocked` | present live | absent in migrations | Keep only if approved; otherwise drop after explicit confirmation |
| `banned_until` | present live | absent in migrations | Keep only if approved; otherwise drop after explicit confirmation |

Drift source: `supabase/migrations/0001_init.sql:14` uses `create table if not exists public.profiles`, so a pre-existing starter table survived every later migration. The ledger and checksums cannot detect this.

**Do not** proceed with the extras (`last_login`, `is_blocked`, `banned_until`) by silently dropping or keeping them. The audit found no source references. Phase 4 must **STOP and ask** which to keep before writing the corrective migration.

### 4.3 RLS inventory

Live `public.profiles` has six starter policies that no repo migration creates:

| Policy | Command | Definition |
|---|---|---|
| `No client delete` | DELETE | `false` |
| `No client insert` | INSERT | `false` |
| `No client update` | UPDATE | `false` |
| `Users can insert own profile` | INSERT | `auth.uid() = id` |
| `Users can read own profile` | SELECT | `auth.uid() = id` |
| `Users can view own profile` | SELECT | `auth.uid() = id` |

The repo has **zero `CREATE POLICY` statements**. All real access is server-side with a service-role key that bypasses RLS. `midterm_overview` is `security_invoker`, service-role only.

Decision 5A is **application-level DB lookup per request**, not per-user database connections. The correct target is:

- RLS enabled, **no permissive policies**.
- No anon/authenticated grants.
- One application DB role (table owner or `BYPASSRLS`) used by the API.
- Ownership checks remain in the application services, as they are today.

Do **not** recreate `auth.uid()` policies. If the user later wants defense-in-depth per-user RLS, that is a separate decision requiring `SET LOCAL app.user_id` on every transaction; it is **not present in the audit** and must not be invented in this migration.

### 4.4 Auth flow map

Current flow:

```text
GET /api/auth/google
  → 302 to ${SUPABASE_URL}/auth/v1/authorize?provider=google&redirect_to=${APP_URL}${next}
  → callback tokens in URL fragment
  → completeGoogleSignIn() scrubs the fragment
  → GET /api/auth/me with Bearer access token
  → authMiddleware calls auth.getUser(token)
  → resolveActor() loads/creates profiles
```

Key references:

- `apps/api/modules/auth/presentation/auth.routes.ts:10-21`
- `apps/api/modules/auth/presentation/auth.controller.ts:23-46`
- `apps/api/middleware/auth.ts:31-83`; `getUser` at `:35`; context at `:68-71`
- `apps/api/modules/auth/infrastructure/supabase-auth.adapter.ts:30,38,46`
- `apps/api/middleware/refresh-blocklist.ts:41-63`
- `packages/frontend/modules/auth/auth.service.ts:16-24,118-158`
- `packages/frontend/adapters/auth/auth-adapter.web.ts:9,25-103`
- `packages/frontend/lib/http-client.ts:98-120`
- `packages/frontend/modules/auth/auth.service.ts:135` (direct Bearer for `/auth/me`)
- `apps/api/core/http/app-env.ts:4-15`

Token storage key: `physics-test-session` (`auth-adapter.web.ts:9`). It stores `{accessToken,refreshToken,expiresAt,profile}` in localStorage.

`AuthPort` shape:

```ts
export interface AuthPort {
  getSession(headers: Headers): Promise<AuthSession | null>;
  signIn(input: { provider: 'google'; callbackURL: string }): Promise<Response>;
  signOut(headers: Headers): Promise<void>;
}
```

`AuthSession` must expose at least `{ user: { id: string; email: string }, token: string }`. The middleware must map it to the existing Hono variables `profile`, `userId`, `email`, `accessToken` (`app-env.ts:6-14`) so application services keep consuming the same context shape.

### 4.5 Redis call sites

| Path:line | Purpose |
|---|---|
| `apps/api/lib/redis.ts:12-38` | Lazy `ioredis` client |
| `apps/api/lib/redis.ts:49-70` | Startup readiness |
| `apps/api/lib/redis.ts:72-77` | Shutdown |
| `apps/api/lib/env.ts:48` | `REDIS_URL` |
| `apps/api/lib/env.ts:50-58` | Prefix and limits |
| `apps/api/middleware/rate-limit.ts:57-68` | Lua sliding window |
| `apps/api/middleware/rate-limit.ts:106-130` | `consumeRedis` |
| `apps/api/middleware/rate-limit.ts:203-216` | Three buckets |
| `apps/api/index.ts:39` | `waitForRedisReady` |
| `apps/api/index.ts:90` | health `redisConfigured` |
| `apps/api/index.ts:101-114` | `auth` and `api` policies |
| `apps/api/modules/attempt/presentation/attempt.routes.ts:22-27` | `attempt-submit` |
| `apps/api/modules/quiz/presentation/quiz.routes.ts:20-25` | `quiz-practice` |
| `apps/api/modules/catalog/presentation/catalog.routes.ts:38-43,56-61` | `catalog-questions`, `catalog-download` |
| `apps/api/modules/enrollment/presentation/enrollment.routes.ts:16-34` | `enrollment-verify`, `enrollment-join` |

`RateLimiter` port:

```ts
export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

export interface RateLimiter {
  consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult>;
}
```

Key shape: `${RATE_LIMIT_PREFIX}:${policy}:${identity}`, `${prefix}:per-ip:ip:${ip}`, `${prefix}:overall:all`. Default prefix `physics:rl`.

### 4.6 Realtime

**Realtime is absent from this repo; no migration action required.** No `postgres_changes`, `.channel(`, or Supabase Realtime subscription exists. `subscribe(` only appears in the local theme adapter.

### 4.7 Storage

One private bucket: `chapter-content`, created at `supabase/migrations/0004_catalog_and_classes.sql:120-124`.

Paths: `{folder}/pdf/{uuid}.{ext}`, `{folder}/images/{uuid}.{ext}`, `{folder}/archives/{uuid}.zip`. Question assets use `questions/{questionId}`.

`ContentStorage` port:

```ts
export interface ContentStorage {
  uploadPdf(folder: string, file: File): Promise<StoredContent>;
  uploadImage(folder: string, file: File): Promise<StoredContent>;
  uploadZip(folder: string, file: File, filename?: string): Promise<StoredContent>;
  download(path: string): Promise<ArrayBuffer>;
  signedUrl(path: string | null | undefined): Promise<string | null>;
  remove(path: string | null | undefined): Promise<void>;
}
```

**No new `files` metadata table.** The audit found existing metadata in `chapter_contents.storage_path`, `question_assets.image_path`, and `question_assets.pdf_path`. Reuse them. A `files` table is `[not present in audit]` and would duplicate live data.

**Do not add a public Nginx `/content/` alias.** Content is private and currently served through the authenticated API proxy (`catalog.app.service.ts:499`) or a 1-hour signed URL. A public alias would bypass access control. Use the API proxy or an authenticated local-file route.

### 4.8 Environment variables

| Variable | Classification | Target |
|---|---|---|
| `NODE_ENV`, `PORT` | KEEP | Keep |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_ANON_KEY` | REMOVE | Delete after cutover |
| `SUPABASE_DB_URL` | REPLACE | `DATABASE_URL` |
| `DATABASE_URL` | KEEP | New Postgres |
| `APP_URL`, `CORS_ORIGIN` | KEEP | Public origins |
| `ADMIN_BOOTSTRAP_EMAILS`, `ALLOWED_EMAIL_DOMAINS` | KEEP | Auth policy |
| `REDIS_URL`, `RATE_LIMIT_*`, `TRUST_PROXY` | KEEP | Redis limiter |
| `EXAM_MAX_ATTEMPTS`, `EXAM_PASS_PERCENTAGE`, `EXAM_LATE_GRACE_SECONDS` | KEEP | Exam policy |
| `NEXT_PUBLIC_SITE_URL`, `API_ORIGIN`, `NEXT_PUBLIC_API_URL`, `ALLOWED_DEV_ORIGINS` | KEEP | Web |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | NEW | Better Auth Google |
| `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | NEW | Sessions |
| `DATABASE_POOL_MAX` | NEW | Pool size |
| `STORAGE_DRIVER`, `STORAGE_ROOT` | NEW | Local storage |
| `S3_*` | NEW (only if decision 6 changes) | Object storage |

Do not read, print, or modify `.env`. Use `.env.local` and add it to `.gitignore` (already covered by `.env.*` at `.gitignore:12-14`).

### 4.9 Refactor backlog

Split **every repository over 200 lines**:

| Lines | File | Split target |
|---:|---|---|
| 1,407 | `apps/api/modules/catalog/infrastructure/catalog.repository.ts` | semester, subject, question, chapter-content, catalog-import repositories |
| 758 | `apps/api/modules/attempt/infrastructure/attempt.repository.ts` | `attempt-write.repository.ts`, `attempt-query.repository.ts` |
| 287 | `apps/api/modules/catalog/infrastructure/assignment.repository.ts` | assignment repository + topic-scope helper |
| 245 | `apps/api/modules/catalog/infrastructure/question-asset.repository.ts` | asset repository + asset cleanup helper |
| 223 | `apps/api/modules/enrollment/infrastructure/enrollment.repository.ts` | code repository + class lookup helper |
| 202 | `apps/api/modules/auth/infrastructure/profile.repository.ts` | profile read/write + classroom assignment |

Do not split:
- `midterm.repository.ts` (169 lines)
- `settings.repository.ts` (125)
- `response.repository.ts` (104)
- `catalog-category.repository.ts` (72)
- `blocklist.repository.ts` (63)
- `supabase-auth.adapter.ts` (49; replaced, not split)

Also split backend services over 200 lines:
- `catalog.app.service.ts` (1,125)
- `quiz.app.service.ts` (745)
- `analytics.app.service.ts` (669)
- `attempt.app.service.ts` (533)
- `enrollment.app.service.ts` (266)

Frontend god files are grandfathered for this migration; list them in the report, do not refactor them.

---

## 5. Architectural Integrity Gate

This is the final gate in Phase 9, repeated from §3 with the real paths.

```bash
grep -rnE "drizzle-orm|prisma|kysely|ioredis|better-auth|@supabase" \
  packages/domain \
  apps/api/modules/*/application
```

Empty = pass. Non-empty = fail. Do not proceed to Phase 10 if failed. `pg` is allowed only in `apps/api/modules/*/infrastructure` and `apps/api/lib/pg.ts`; verify it separately.

---

## 6. The 10-Phase Execution Plan

Each phase names the files it touches and ends with a concrete gate. A gate failing twice stops execution.

### Phase 0 — Preflight and live DB vulnerability check

**Files:** none (read-only). `migration/00-README.md` through `13-checklist.md`.

Tasks:

1. `git status --short`; create `migration/supabase-off` from `main`.
2. Run the live RLS pre-check against the database selected by the current migration credentials. Do **not** run it against `testify_dev`.
3. Run the baseline integrity gate and record the hit count.
4. Confirm `migration/00`–`13` are intact.
5. Confirm no ORM will be installed.

RLS pre-check (constraint D):

```sql
select policyname, cmd, roles::text, qual, with_check
from pg_policies
where schemaname = 'public' and tablename = 'profiles';

select t.tgname, p.proname, pg_get_triggerdef(t.oid) as definition
from pg_trigger t
join pg_proc p on p.oid = t.tgfoid
where t.tgrelid = to_regclass('public.profiles')
  and not t.tgisinternal;

select t.tgname, p.proname, pg_get_triggerdef(t.oid) as definition
from pg_trigger t
join pg_proc p on p.oid = t.tgfoid
where t.tgrelid = to_regclass('auth.users')
  and not t.tgisinternal;
```

Stop condition: if `Users can insert own profile` exists **and** no non-internal BEFORE INSERT trigger on `public.profiles` pins `role`, **STOP and report**. This is a live vulnerability, not a migration issue.

The audit already observed the six policies and no `profiles` trigger. **Expect Phase 0 to stop.** Do not proceed to Phase 1 until the user chooses to fix the live policy first or accepts a documented risk.

Baseline gate:

```bash
grep -rnE "drizzle-orm|prisma|kysely|ioredis|better-auth|@supabase" \
  packages/domain apps/api/modules/*/application
```

Expected: 2 hits, both `catalog.app.service.ts:26,618`. Record.

**Gate:** RLS result recorded; baseline integrity count recorded; branch created; `git status` clean.

### Phase 1 — Install / remove dependencies

**Files:** `apps/api/package.json`, `bun.lock`.

Add (pin exact versions after checking the registry):

```text
pg
@types/pg (dev)
better-auth
```

Keep `ioredis` and `hono`.

Do not install an ORM. Do not install `hono-rate-limiter`, `@hono-rate-limiter/redis`, `hono-file-upload`, `file-type`, or `sharp` — they are `[not present in audit]` (they are not in `migration/08-dependencies.md`) and were not approved. If you believe they are required, STOP and ask.

`@supabase/ssr` is not installed in this repo; there is nothing to remove. Keep `@supabase/supabase-js` until the final import is gone, then remove it in Phase 9.

**Gate:**

```bash
bun install --frozen-lockfile
node -e 'const p=require("./apps/api/package.json"); const bad=["drizzle-orm","drizzle-kit","prisma","@prisma/client","kysely"].filter((n)=>p.dependencies?.[n]||p.devDependencies?.[n]); if(bad.length){console.error(bad);process.exit(1)}' # empty
bun pm ls --all | grep -E " pg@|better-auth|ioredis" # pg + better-auth + ioredis
# `bun pm ls --all` will also show Better Auth's transitive kysely adapters. That is accepted.
```

`package.json` diff must contain only the approved additions. No source change in this phase.

### Phase 2 — Local Postgres and Redis

**Files:** `.env.local` (not committed), `.gitignore` (already ignores `.env.*`), local service config.

Tasks:

1. Provision Postgres and `createdb testify_dev`. If Postgres/Redis are not installed, use the OS package manager and record the version; the audit did not prescribe OS install commands (`[not present in audit]`).
2. Configure Redis: `maxmemory 256mb`, `maxmemory-policy noeviction`, persistence off.
3. Write `.env.local` with `DATABASE_URL`, `REDIS_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `STORAGE_DRIVER=local`, `STORAGE_ROOT`.
4. Do not modify `apps/api/.env`.

**Gate:**

```bash
pg_isready -d "$DATABASE_URL"
psql "$DATABASE_URL" -c 'select current_database(), current_user, version();'
redis-cli -u "$REDIS_URL" PING
redis-cli -u "$REDIS_URL" CONFIG GET maxmemory maxmemory-policy
```

Expected: Postgres ready, `PONG`, `maxmemory 268435456`, `maxmemory-policy noeviction`.

### Phase 3 — Better Auth, cookies, preserved UUIDs (highest-risk phase)

This phase converges decision 2A and constraints (A), (F). It is the highest-risk phase.

**Files:**

```text
apps/api/modules/auth/application/auth.app.service.ts
apps/api/modules/auth/infrastructure/better-auth.provider.ts          (new)
apps/api/modules/auth/infrastructure/postgres-profile.repository.ts   (new)
apps/api/modules/auth/presentation/auth.routes.ts
apps/api/modules/auth/presentation/auth.controller.ts
apps/api/middleware/auth.ts
apps/api/middleware/refresh-blocklist.ts
apps/api/core/http/app-env.ts
apps/api/composition-root.ts
packages/frontend/lib/http-client.ts
packages/frontend/modules/auth/auth.service.ts
packages/frontend/adapters/auth/auth-adapter.web.ts
packages/frontend/modules/auth/auth.service.test.ts
apps/api/tests/helpers/integration.ts
```

Tasks:

1. Create Better Auth tables and config. Mount the handler in `apps/api/modules/auth/presentation/auth.routes.ts`; keep `/api/auth/*` under the existing API mount.
2. Preserve every existing `profiles.id` UUID as the Better Auth user ID. Do not generate new IDs. Do not add a mapping table.
3. Migrate Google provider accounts. Link by the existing email/Google account; do not copy password hashes (there are none).
4. Replace `apps/api/middleware/auth.ts` with a middleware that calls `AuthPort.getSession(headers)`, loads the profile from the DB, and sets the same Hono variables:
   - `profile` (`ProfileSnapshot`)
   - `userId` (string)
   - `email` (string)
   - `accessToken` (string; use the Better Auth session token or an empty string if unavailable)
   This is constraint (F). Application services must not change their `c.get(...)` reads.
5. Replace the four middleware Supabase hits (`auth.ts:9,35`, `refresh-blocklist.ts:5,47`). Reimplement the blocked-user refresh guard against the Better Auth session refresh; do not rotate twice.
6. Remove the two application-layer Supabase hits before the gate:
   - `catalog.app.service.ts:26` import.
   - `catalog.app.service.ts:618-626` direct `profiles` update; move to `ProfileRepository.setClassroomIfUnset`.
   - `catalog.app.service.ts:102-104` default repository construction; inject via `catalog.module.ts`.
7. Frontend: delete the localStorage bearer path.
   - `packages/frontend/lib/http-client.ts:107` remove `Authorization: Bearer`.
   - `packages/frontend/lib/http-client.ts:120` add `credentials: 'include'`.
   - `packages/frontend/modules/auth/auth.service.ts:135` remove the direct Bearer header; call `/auth/me` with credentials.
   - `packages/frontend/adapters/auth/auth-adapter.web.ts:9,25-103` remove `physics-test-session` reads/writes.
   - `packages/frontend/modules/auth/auth.service.test.ts:66,76` replace bearer-header assertions with cookie-jar assertions.
   - Every test fixture that mocks `Authorization` must switch to cookie jars. Do not support both modes.
8. Cookies: `HttpOnly`, `Secure` in production, `SameSite=Lax`, path `/`. Keep CORS credentials for the web origin.
9. Google callback: register **one** public origin.
   - Preferred same-origin web: `http://localhost:3000/api/auth/callback/google`; set `BETTER_AUTH_URL=http://localhost:3000`; Next rewrites `/api/*` to the API (`apps/web/next.config.ts:32`).
   - Direct API alternative: `http://localhost:8000/api/auth/callback/google`; set `BETTER_AUTH_URL=http://localhost:8000`.
   - Do not register both as production callbacks.
10. Do not add email/password production routes. The app is Google-only; email/password auth is `[not present in audit]`. For automated tests, use a test-only provider/session seeded under `NODE_ENV=test`; do not expose it in production.

Migration scale: at audit time there are **4 profiles and 4 attempts**. The cutover is small, but preserving all four UUIDs and 200 responses is mandatory.

**Gate:**

```bash
# OAuth redirect builds with state
curl -i "http://localhost:3000/api/auth/sign-in/social?provider=google"

# Session is a cookie, not a bearer token
curl -i -c cookies.txt "http://localhost:3000/api/auth/get-session"
grep -i "set-cookie" cookies.txt | grep -i "httponly"

# No localStorage bearer path remains
grep -rn "physics-test-session" packages/frontend apps/web
grep -rn "Authorization.*Bearer" packages/frontend apps/web

# Application layer is Supabase-free
grep -rn "@supabase\|getSupabaseAdmin" apps/api/modules/*/application

# Preserved users
psql "$DATABASE_URL" -c "select count(*) from profiles;"
psql "$DATABASE_URL" -c "select count(*) from \"user\";"
```

Expected: a 302 to Google with `state`; an httpOnly session cookie; both greps empty; profile count equals Better Auth user count (4 at audit start); application Supabase grep empty.

### Phase 4 — Schema baseline, domain entities, repository split

**Files:**

```text
supabase/migrations/0030_reconcile_profiles.sql          (new)
supabase/migrations/0031_better_auth_functions.sql       (new)
apps/api/modules/catalog/infrastructure/repositories/*.repository.ts (new)
apps/api/modules/attempt/infrastructure/repositories/*.repository.ts (new)
apps/api/modules/catalog/infrastructure/catalog.repository.ts (delete after split)
apps/api/modules/attempt/infrastructure/attempt.repository.ts (delete after split)
apps/api/modules/catalog/infrastructure/assignment.repository.ts
apps/api/modules/catalog/infrastructure/question-asset.repository.ts
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts
apps/api/modules/auth/infrastructure/profile.repository.ts
apps/api/modules/attempt/application/ports/AttemptSubmission.ts (new)
apps/api/modules/attempt/application/attempt.app.service.ts
packages/domain/modules/attempt/attempt.aggregate.ts
packages/domain/value-objects/score.vo.ts
packages/shared/request-dtos/catalog.ts
```

Tasks:

1. Capture `pg_dump --schema-only` to `migration/baseline/live-schema.sql` for review. Do not create a second migration system; apply forward migrations from `supabase/migrations/0030_*.sql`.
2. Correct `profiles`:
   ```sql
   alter table public.profiles alter column role set default 'student';
   update public.profiles set role = 'student' where role not in ('student','admin');
   alter table public.profiles add constraint profiles_role_check check (role in ('student','admin'));
   alter table public.profiles alter column email set not null;
   alter table public.profiles alter column created_at type timestamptz using created_at at time zone 'UTC';
   ```
   Before `SET NOT NULL`, verify zero null emails. If any exist, STOP and ask.
3. Decide `last_login`, `is_blocked`, `banned_until`: the audit found no source references. **STOP and ask** whether to keep or drop before writing the migration. Do not silently drop data-bearing columns.
4. Create/verify the domain entities that actually exist:
   - `packages/domain/modules/attempt/attempt.aggregate.ts`
   - `packages/domain/modules/profile/profile.types.ts`
   - `packages/domain/modules/quiz/question-selection.ts`
   - `packages/domain/value-objects/score.vo.ts`
   Do **not** create an idealized `domain/entities/` tree.
5. Catalog has no domain aggregate; its types live in `packages/shared/request-dtos/catalog.ts`. Constraint (B) says stop if splitting reveals an aggregate the domain does not cover. If preserving the service contract requires new catalog domain rules, **STOP and ask**. A persistence split that returns existing shared DTOs is allowed.
6. Split `catalog.repository.ts` by aggregate:
   - `repositories/semester.repository.ts` — semesters, classes, class_subjects
   - `repositories/subject.repository.ts` — subjects, chapters, topics
   - `repositories/question.repository.ts` — questions + `catalog_question_stats`/`catalog_question_counts`
   - `repositories/chapter-content.repository.ts` — chapter contents
   - `repositories/catalog-import.repository.ts` — `import_catalog_bulk`
   Every file ≤200 lines. Move all **51** `.from(...)` sites to `pg` SQL. Delete `catalog.repository.ts` only after all call sites move.
7. Split `attempt.repository.ts` into write/query repositories, each ≤200 lines. Move its 15 `.from(...)` sites to `pg`.
8. Split the other repositories over 200 lines: `assignment` (287), `question-asset` (245), `enrollment` (223), `profile` (202).
9. Keep `submit_attempt` as a PostgreSQL function. Create `apps/api/modules/attempt/application/ports/AttemptSubmission.ts`:
   ```ts
   export interface AttemptSubmission {
     submit(userId: string, attemptId: string, answers: AnswerInput[]): Promise<GradedResult>;
   }
   ```
   `postgres-attempt.repository.ts` calls `select * from public.submit_attempt(...)` via `pg`. Do not inline grading logic in TypeScript.
10. Recreate `handle_new_user`, `submit_attempt`, `import_catalog_bulk`, `catalog_question_counts`, `catalog_question_stats`, and `consume_class_enrollment_code` in the new schema. Remove `notify pgrst` (`0028_class_enrollment_codes.sql:97`).
11. Recreate `midterm_overview` after all tables exist.

Every table from `03-database.md` must exist in Phase 4:

```text
profiles attempts attempt_responses semesters classes subjects class_subjects
chapters topics questions chapter_contents midterms midterm_subjects midterm_chapters
blocked_users quiz_assignments quiz_assignment_topics question_assets
security_settings class_enrollment_codes
```

**Gate:**

```bash
psql -d testify_dev -c "\dt"   # all 20 tables + midterm_overview
psql -d testify_dev -c "select column_default from information_schema.columns where table_name='profiles' and column_name='role';"  # 'student'
wc -l apps/api/modules/*/infrastructure/repositories/*.ts   # every file <= 200
grep -rn "\.from(" apps/api/modules/*/infrastructure/repositories   # empty
grep -rn "submit_attempt" apps/api/modules/attempt/infrastructure   # exactly one RPC call
grep -rnE "drizzle-orm|prisma|kysely" packages/domain apps/api/modules/*/application  # empty
```

### Phase 5 — RLS and authorization

**Files:** `supabase/migrations/0032_drop_starter_policies.sql` (new); application services that enforce ownership.

Tasks:

1. Drop the six starter policies from `public.profiles`:
   ```sql
   drop policy if exists "No client delete" on public.profiles;
   drop policy if exists "No client insert" on public.profiles;
   drop policy if exists "No client update" on public.profiles;
   drop policy if exists "Users can insert own profile" on public.profiles;
   drop policy if exists "Users can read own profile" on public.profiles;
   drop policy if exists "Users can view own profile" on public.profiles;
   ```
2. Do not recreate `auth.uid()` policies. Decision 5A is application-level DB lookup. Per-user RLS with `SET LOCAL app.user_id` is `[not present in audit]`; if it is required, **STOP and ask** before changing the transaction model.
3. Keep RLS enabled with no policies; revoke `anon`/`authenticated`; grant only the app DB role.
4. Keep ownership checks in `attempt.app.service.ts`, `analytics.app.service.ts`, and `catalog.app.service.ts`. The middleware already sets `userId`; use it.

**Gate:**

```bash
psql -d testify_dev -c "select tablename,policyname from pg_policies where schemaname='public';"  # zero rows
psql -d testify_dev -c "select has_table_privilege('anon','public.attempts','select');"          # false
```

Plus a live test: user A cannot read user B's attempt detail or report.

### Phase 6 — Redis rate limiting

**Files:**

```text
apps/api/modules/rate-limit/application/ports/rate-limiter.ts        (new)
apps/api/modules/rate-limit/infrastructure/redis-rate-limiter.ts     (new)
apps/api/modules/rate-limit/presentation/rate-limit.middleware.ts    (new)
apps/api/middleware/rate-limit.ts                                    (replace/delete)
apps/api/index.ts
apps/api/modules/*/presentation/*.routes.ts
```

Tasks:

1. Move the Lua sliding-window from `apps/api/middleware/rate-limit.ts:57-68` into `redis-rate-limiter.ts`; do not rewrite the algorithm.
2. Implement the `RateLimiter` port; only the infrastructure file imports `ioredis`.
3. Preserve three buckets per request (policy, per-IP, overall), headers, memory fallback, prefix, and failure behavior.
4. Add a strict login limiter: 5 failed attempts / 15 minutes / IP, distinct prefix. This is a new requirement; keep it separate from the existing `auth` policy.
5. Preserve policy names and `physics:rl` through cutover.

**Gate:**

```bash
bun test apps/api/middleware/__tests__/rate-limit.test.ts
grep -rn "ioredis" apps/api/modules/*/application apps/api/modules/*/presentation  # empty
redis-cli -u "$REDIS_URL" CONFIG GET maxmemory-policy                               # noeviction
```

Manual: the 6th rapid failed login returns 429; keys appear under `physics:rl:*` or the new login prefix; stopping Redis follows the documented fail-open/503 behavior.

### Phase 7 — Storage

**Files:**

```text
apps/api/modules/catalog/application/ports/content-storage.ts       (new)
apps/api/modules/catalog/infrastructure/storage/local-content-storage.ts (new)
apps/api/modules/catalog/infrastructure/content-storage.ts          (replace)
apps/api/modules/catalog/application/catalog.app.service.ts
supabase/migrations/0033_storage_metadata.sql                       (only if a real gap is found)
scripts/migrate-content-bucket.ts                                   (new)
```

Tasks:

1. Implement `ContentStorage` against `STORAGE_ROOT`, preserving exact keys.
2. Keep metadata in `chapter_contents` and `question_assets`. Do **not** add a `files` table; that is `[not present in audit]`.
3. Copy the `chapter-content` bucket byte-for-byte with a checksum manifest. Preserve content types and the ZIP-as-`pdf` compatibility case.
4. Serve downloads through the existing API proxy. Do **not** add a public Nginx `/content/` alias; the bucket is private.
5. Keep 1-hour signed URL semantics; if using local signed tokens, preserve expiry and auth.

**Gate:**

```bash
CATALOG_CONTENT_INTEGRATION=1 bun test apps/api/tests/chapter-content.integration.test.ts
bun test apps/api/tests/cors-and-upload-errors.test.ts
sha256sum -c migration/content-checksums.sha256
grep -rn "@supabase\|storage\.from" apps/api/modules/catalog  # empty
```

Upload/retrieve/delete round-trip passes; every migrated object checksum matches; non-owner access is denied.

### Phase 8 — Browser and application verification

**Files:** `tests/e2e/*.spec.ts` (new, if Playwright is approved); existing `apps/api/tests/*`.

Playwright is **not installed** at audit time (`[not present in audit]`). Do not add it without approval. If it is approved, add `@playwright/test` as a root dev dependency and run:

```bash
bunx playwright test --project=chromium --workers=1
```

If not approved, implement the same cases as Bun HTTP tests and record the substitution.

Cases:

1. Google sign-in (mock or seeded session; never real Google in CI) → session cookie → logout.
2. Session expiry via cookie.
3. Admin-only route rejects non-admin.
4. User A cannot read user B's attempt/report.
5. 6 rapid failed logins → 429; window recovers.
6. Attempt submission calls `submit_attempt` and returns the correct grade.
7. Content upload/download/delete.
8. Constraint (A): session cookie is `HttpOnly`; `localStorage.getItem('physics-test-session')` is null after login.
9. Constraint (F): application services still read the same Hono variables.

**Gate:** 100% pass, no skipped security cases; report path captured. If Playwright is not installed, the Bun test output is the evidence.

### Phase 9 — Build and final integrity audit

**Files:** all changed files; `migration/15-execution-report.md`.

Tasks:

```bash
bun run build
bun run typecheck
bun test
bunx tsc --noEmit -p apps/web/tsconfig.json
git diff --check
```

Then the architectural gate:

```bash
grep -rnE "drizzle-orm|prisma|kysely|ioredis|better-auth|@supabase" \
  packages/domain \
  apps/api/modules/*/application
```

Must be empty. Then:

```bash
grep -rn "from ['\"]pg['\"]" packages/domain apps/api/modules/*/application  # empty
git diff --name-only --diff-filter=AM | grep -E '\.(ts|tsx)$' | xargs wc -l
```

Every **changed/new** backend file must be ≤200 lines, or justified in the report. Existing untouched frontend files are grandfathered; list them with line counts.

Also remove `@supabase/supabase-js` from `apps/api/package.json` now that no import remains, then rerun `bun install` and the gates.

**Gate:** build passes; integrity gate empty; `pg` only in infrastructure; smoke test passes; file-size audit clean for changed files.

### Phase 10 — Final report

Write `migration/15-execution-report.md` with:

- files added/modified/deleted and line counts;
- file count per layer;
- dependency-direction proof (`pg` only in infrastructure; no app-level ORM; Better Auth's transitive Kysely documented);
- schema diff summary (baseline + corrections);
- RLS strategy per table (final policy text: none, deny-by-default);
- Redis inventory per call site and confirmation of no drift;
- Realtime: absent, no action;
- storage checksum summary;
- test/Playwright results and report path;
- every changed file >200 lines with justification;
- constraint (A) grep result (`physics-test-session`, `Authorization.*Bearer` empty);
- constraint (D) RLS pre-check result;
- constraint (F) context parity proof;
- human tasks remaining;
- confirmation that no push to `main`/protected branches occurred.

**Gate:** user accepts the report before the old database/bucket is deleted.

---

## 7. Hard Constraints

- **No `git push` to `main`, `master`, production, or `release/*`.** Only `migration/*` branches are pushable, and only when the user asks.
- **No touching production `.env` files.** Use `.env.local`.
- **No Docker.**
- **No MongoDB.**
- **No app-level ORM.** No direct Drizzle/Prisma/Kysely dependency and no ORM import outside infrastructure. Better Auth's transitive Kysely is accepted; `pg` + SQL remains the application data layer.
- **Stop and ask the user if any locked decision requires deviation.**

---

## 8. Starter Checklist

Copy of `migration/13-checklist.md`, extended with constraints (A)–(F).

### Checklist Phase 0 — Preflight

- [ ] Confirm the user approved this file.
- [ ] Branch `migration/supabase-off`; `git status` clean.
- [ ] Record source commit SHA.
- [ ] Run `pg_policies` and `pg_trigger` on the live DB.
- [ ] If `Users can insert own profile` exists and no trigger pins `role`, STOP and report.
- [ ] Record baseline integrity-gate hit count (expected 2).
- [ ] Confirm `migration/00`–`13` intact.
- [ ] Constraint (D): record the RLS result.
- [ ] Constraint (E): confirm no direct ORM; Better Auth's transitive Kysely is accepted.

- [ ] Gate: RLS resolved, baseline recorded, branch created.

### Checklist Phase 1 — Dependencies

- [ ] Add `pg`, `@types/pg`, `better-auth`.
- [ ] Keep `ioredis`.
- [ ] Do not add a direct ORM or the unapproved packages.
- [ ] Constraint (E): no direct Drizzle/Prisma/Kysely and no ORM imports; Better Auth's transitive Kysely is accepted.
- [ ] `bun install --frozen-lockfile` clean.

- [ ] Gate: approved package diff only.

### Checklist Phase 2 — Postgres + Redis

- [ ] `createdb testify_dev`.
- [ ] Redis 256 MB `noeviction`, persistence off.
- [ ] `.env.local` written; `.env` untouched.
- [ ] `pg_isready`, `redis-cli PING`.

- [ ] Gate: Gate 2 commands pass.

### Checklist Phase 3 — Auth

- [ ] Better Auth tables/config/handler.
- [ ] Preserve all 4 profile UUIDs (audit scale).
- [ ] `AuthPort` implemented; middleware parity (`profile`, `userId`, `email`, `accessToken`).
- [ ] Blocked-user refresh guard.
- [ ] Remove 4 middleware Supabase hits.
- [ ] Remove 2 application Supabase hits.
- [ ] Constraint (A): cookies, `credentials:'include'`, no localStorage bearer.
- [ ] Constraint (F): application services unchanged in context reads.
- [ ] Update every bearer-token test fixture.
- [ ] Google callback registered (one origin).
- [ ] No email/password production routes.

- [ ] Gate: cookie session, preserved user count, both greps empty.

### Checklist Phase 4 — Schema + repositories

- [ ] Baseline live schema.
- [ ] Fix `profiles.role`, `email`, `created_at`.
- [ ] Decide live-only columns; STOP and ask.
- [ ] Create/verify real domain entities.
- [ ] Split `catalog.repository.ts` (1,407 lines, 51 sites).
- [ ] Split `attempt.repository.ts` (758).
- [ ] Split assignment (287), question-asset (245), enrollment (223), profile (202).
- [ ] Every repository ≤200.
- [ ] `submit_attempt` remains a PG function; port created.
- [ ] All 20 tables + view exist.
- [ ] Constraint (B): no repository >200; stop if missing aggregate.
- [ ] Constraint (C): no grading logic in TS.

- [ ] Gate: table list, role default, line counts, zero `.from(`, one RPC call.

### Checklist Phase 5 — RLS / authz

- [ ] Drop six starter policies.
- [ ] No per-user `auth.uid()` policies.
- [ ] Revoke anon/authenticated.
- [ ] App role only.
- [ ] Cross-user tests.

- [ ] Gate: zero policies; anon denied; user A ≠ user B.

### Checklist Phase 6 — Redis

- [ ] `RateLimiter` port + Redis adapter.
- [ ] Reuse Lua.
- [ ] Three buckets + memory fallback.
- [ ] Strict login 5/15 min.
- [ ] Keep prefix/policy names.
- [ ] `ioredis` only in infrastructure.

- [ ] Gate: limiter tests, 429 on 6th login, `noeviction`.

### Checklist Phase 7 — Storage

- [ ] `ContentStorage` port + local adapter.
- [ ] Reuse `chapter_contents`/`question_assets`; no `files` table.
- [ ] Byte-for-byte copy + checksums.
- [ ] API proxy; no public Nginx alias.
- [ ] Private access enforced.

- [ ] Gate: round-trip, checksums, 403 for non-owner.

### Checklist Phase 8 — E2E

- [ ] Google mock/seeded login.
- [ ] Cookie session/logout/expiry.
- [ ] Admin rejection.
- [ ] Cross-user isolation.
- [ ] Rate limit 429.
- [ ] `submit_attempt` RPC.
- [ ] Content flow.
- [ ] Constraint (A): httpOnly cookie; no `physics-test-session`.
- [ ] Constraint (F): context shape.
- [ ] Playwright only if approved; otherwise Bun tests.

- [ ] Gate: 100% pass, no skipped security cases.

### Checklist Phase 9 — Build/audit

- [ ] `bun run build`.
- [ ] root + web typecheck.
- [ ] `bun test`.
- [ ] integrity gate empty.
- [ ] `pg` only in infrastructure.
- [ ] changed files ≤200 or justified.
- [ ] remove `@supabase/supabase-js`.
- [ ] `git diff --check`.

- [ ] Gate: all pass; otherwise stop.

### Checklist Phase 10 — Report

- [ ] `migration/15-execution-report.md`.
- [ ] all required sections.
- [ ] no push to main.
- [ ] user accepts before deleting old DB/bucket.

- [ ] Gate: report accepted.

### Constraint add-ons

- [ ] (A) no dual auth mode; localStorage removed; cookie tests updated.
- [ ] (B) every repository ≤200; `catalog.repository.ts` split; stop on missing aggregate.
- [ ] (C) `submit_attempt` PG function + `AttemptSubmission` port.
- [ ] (D) live RLS pre-check in Phase 0; stop on the vulnerable policy.
- [ ] (E) no app-level ORM; `pg` only in infrastructure; Better Auth's transitive Kysely documented.
- [ ] (F) middleware sets the same context keys/shapes.

---

## 9. Human Tasks Remaining

- **BLOCKING — Google Cloud Console:** register `http://localhost:3000/api/auth/callback/google` (dev) and `https://<prod-domain>/api/auth/callback/google` (prod). Paste Client ID/Secret into `.env.local` when Phase 3 requests them. If you choose the direct API origin, register `http://localhost:8000/api/auth/callback/google` instead; do not register both for production.
- **BLOCKING — RLS pre-check result review:** if Phase 0 finds `Users can insert own profile` and no trigger pins `role`, decide whether to fix the live Supabase policy first or accept documented risk. This gates Phase 1. The audit observed this condition; expect to stop.
- **BLOCKING — Live-only columns:** decide whether to keep or drop `last_login`, `is_blocked`, `banned_until`. The audit found no source references. This gates Phase 4.
- **NON-BLOCKING — Production cutover window:** decision 7A is a maintenance window. Coordinate with the 4 users and schedule around the 4 existing attempts.
- **NON-BLOCKING — Live Supabase backup:** take a `pg_dump` before cutover. Staging is `testify_dev`, not live.
- **NON-BLOCKING — Supabase project deletion:** only after the rollback window.

---

## 10. Final Note

This prompt was generated from a full audit of the current repo on **2026-12-06**. All path:line references were accurate at audit time. If files have moved since, trust the repo over this prompt and flag the discrepancy in `migration/15-execution-report.md`. Do not push to main. Stop at every phase gate. Stop and ask if any locked decision requires deviation.
