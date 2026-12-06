# 01 — Supabase / Auth / Storage Inventory

## Summary

| Metric | Count |
|---|---:|
| Supabase symbol hits (`@supabase/*`, `getSupabaseAdmin`, `getSupabaseAnon`) | **143** |
| `service_role`/admin client call sites | 128 in module infrastructure |
| Application-layer Supabase hits | 2 |
| Middleware Supabase hits | 4 |
| `apps/api/lib` Supabase hits | 4 |
| Test Supabase hits | 5 |
| Web / frontend / domain / shared Supabase hits | **0** |
| PostgREST `.from(...)` calls | **120** |
| RPC `.rpc(...)` calls | **5** |
| Supabase Auth calls | 6 |
| Supabase Storage calls | 14 |

The browser never imports `@supabase/supabase-js`. OAuth is brokered by the API, and all database access is server-side with the service-role key. This is the single most favorable fact for the migration: the frontend contract is already HTTP, not Supabase.

## Layer classification

| Layer | Files | Symbol hits | Notes |
|---|---|---:|---|
| API infrastructure repositories/adapters | 13 | 128 | All PostgREST/RPC/storage access |
| API application services | 1 | 2 | `catalog.app.service.ts` bypasses its repository |
| API middleware | 2 | 4 | Token verification and refresh blocklist |
| API lib | 2 | 4 | Client factories and error typing |
| API tests/helpers | 4 | 5 | Fakes plus live admin helpers |
| Web / packages | 0 | 0 | No SDK dependency in browser/domain |

## Full symbol inventory (143)

Line numbers are inclusive references. `@supabase` here includes type-only imports.

### Infrastructure (128)

```text
apps/api/modules/catalog/infrastructure/catalog.repository.ts: 16 191 427 441 457 484 495 501 510 530 541 546 558 566 577 587 597 608 617 627 642 653 658 665 679 707 728 751 777 788 809 840 864 890 901 910 1006 1028 1054 1080 1091 1101 1111 1132 1168 1179 1192 1223 1258 1299 1327 1391
apps/api/modules/catalog/infrastructure/question-asset.repository.ts: 2 97 115 135 156 194 205 212 227 238
apps/api/modules/catalog/infrastructure/assignment.repository.ts: 3 61 78 177 191 202 214
apps/api/modules/catalog/infrastructure/midterm.repository.ts: 2 60 71 74 86 102 112 122 137 150 166
apps/api/modules/catalog/infrastructure/content-storage.ts: 2 44 66 87 100 111 119
apps/api/modules/attempt/infrastructure/attempt.repository.ts: 17 20 266 405
apps/api/modules/auth/infrastructure/profile.repository.ts: 4 35 49 69 80 93 109 122 148 160
apps/api/modules/auth/infrastructure/blocklist.repository.ts: 2 17 41
apps/api/modules/auth/infrastructure/supabase-auth.adapter.ts: 6 7 30 38 46
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts: 2 76 87 99 114 124 138 152 169 200 211 217
apps/api/modules/analytics/infrastructure/response.repository.ts: 10 78 93
apps/api/modules/settings/infrastructure/settings.repository.ts: 3 46 104 114
```

### Application (2)

```text
apps/api/modules/catalog/application/catalog.app.service.ts: 26 618
```

`26` imports `getSupabaseAdmin`; `618` performs a direct `profiles` update. This is a DDD violation, not merely an inventory item.

### Middleware (4)

```text
apps/api/middleware/auth.ts: 9 35
apps/api/middleware/refresh-blocklist.ts: 5 47
```

### Lib (4)

```text
apps/api/lib/supabase.ts: 2 13 32
apps/api/lib/supabase-errors.ts: 1
```

### Tests (5)

```text
apps/api/tests/attempt-progress.integration.test.ts: 2
apps/api/tests/catalog-type-filter.integration.test.ts: 128 129
apps/api/tests/cors-and-upload-errors.test.ts: 54 55
```

## PostgREST query inventory (120)

```text
apps/api/modules/catalog/application/catalog.app.service.ts: 619
apps/api/modules/catalog/infrastructure/catalog.repository.ts: 192 428 442 458 485 495 501 511 531 541 547 559 567 578 588 598 609 618 628 643 653 659 666 680 708 729 752 778 788 809 841 865 891 901 911 1006 1029 1055 1081 1092 1101 1112 1133 1169 1180 1259 1300 1333 1382
apps/api/modules/catalog/infrastructure/question-asset.repository.ts: 98 116 135 157 195 206 213 228 239
apps/api/modules/catalog/infrastructure/assignment.repository.ts: 62 79 178 192 203 216 222 235 253 270 281
apps/api/modules/catalog/infrastructure/midterm.repository.ts: 87 103 113 123 138 151 166
apps/api/modules/attempt/infrastructure/attempt.repository.ts: 270 427 461 474 496 549 568 612 627 644 659 684 693 746
apps/api/modules/auth/infrastructure/profile.repository.ts: 35 50 70 81 94 110 123 149 167 189
apps/api/modules/auth/infrastructure/blocklist.repository.ts: 18 45 52
apps/api/modules/enrollment/infrastructure/enrollment.repository.ts: 77 88 100 115 125 140 141 153 170 201 211
apps/api/modules/analytics/infrastructure/response.repository.ts: 79 94
apps/api/modules/settings/infrastructure/settings.repository.ts: 47 105 115
```

The five RPC calls are listed separately below.

## RPC inventory (5)

| Path:line | RPC | Purpose |
|---|---|---|
| `apps/api/modules/catalog/infrastructure/catalog.repository.ts:1192` | `catalog_question_stats` | Topic/difficulty/type/kind counts |
| `apps/api/modules/catalog/infrastructure/catalog.repository.ts:1223` | `catalog_question_counts` | Total counts per subject |
| `apps/api/modules/catalog/infrastructure/catalog.repository.ts:1391` | `import_catalog_bulk` | Transactional catalog import |
| `apps/api/modules/attempt/infrastructure/attempt.repository.ts:588` | `submit_attempt` | Atomic grade + responses |
| `apps/api/modules/enrollment/infrastructure/enrollment.repository.ts:217` | `consume_class_enrollment_code` | Atomic code use increment |

`import_catalog_bulk` and `submit_attempt` are the two must-port functions. The others are read-only or single-row atomic updates.

## Auth call inventory (6)

| Path:line | Call | Purpose |
|---|---|---|
| `apps/api/middleware/auth.ts:35` | `auth.getUser(token)` | Verify every bearer token |
| `apps/api/middleware/refresh-blocklist.ts:48` | `auth.refreshSession` | Resolve account before blocking refresh |
| `apps/api/modules/auth/infrastructure/supabase-auth.adapter.ts:30` | `auth.refreshSession` | Rotate refresh token |
| `.../supabase-auth.adapter.ts:38` | `auth.getUser` | Verify token for `/auth/me` actor |
| `.../supabase-auth.adapter.ts:46` | `auth.admin.signOut` | Revoke access token |
| `apps/api/modules/auth/infrastructure/profile.repository.ts:170` | `auth.admin.deleteUser` | Delete Auth user after profile |

Admin creation is not in `apps/api`; integration tests call Supabase’s `/auth/v1/admin/generate_link` and `/auth/v1/admin/users` (`apps/api/tests/helpers/integration.ts:101,141`).

## Storage inventory (14)

All production storage access is in `content-storage.ts`:

```text
upload PDF        apps/api/modules/catalog/infrastructure/content-storage.ts:44-51
upload image      apps/api/modules/catalog/infrastructure/content-storage.ts:66-73
upload ZIP        apps/api/modules/catalog/infrastructure/content-storage.ts:87-94
download bytes    apps/api/modules/catalog/infrastructure/content-storage.ts:100-108
signed URL (1h)   apps/api/modules/catalog/infrastructure/content-storage.ts:111-115
remove object     apps/api/modules/catalog/infrastructure/content-storage.ts:117-121
```

`catalog.app.service.ts` calls that adapter at `:369`, `:381`, `:426`, `:449`, `:475`, `:499`, `:515`, `:1123`. Section `07-storage.md` covers paths and limits.

## HTTP/OAuth endpoints built by hand

| Path:line | URL | Note |
|---|---|---|
| `apps/api/modules/auth/presentation/auth.controller.ts:38-45` | `${SUPABASE_URL}/auth/v1/authorize` | Google provider, anon key in query |
| `apps/api/scripts/seed-catalog.ts:69` | `${SUPABASE_URL}/rest/v1/rpc/import_catalog_bulk` | Deployment/seed script |
| `apps/api/tests/helpers/integration.ts:85` | `${supabaseUrl}/rest/v1/${path}` | Test fixture access |
| `apps/api/tests/helpers/integration.ts:101` | `${supabaseUrl}/auth/v1/admin/generate_link` | Test user creation |
| `apps/api/tests/helpers/integration.ts:114` | `${supabaseUrl}/auth/v1/verify` | Test session creation |
| `apps/api/tests/helpers/integration.ts:141` | `${supabaseUrl}/auth/v1/admin/users` | Test user admin |
| `apps/api/tests/helpers/integration.ts:176` | `${supabaseUrl}/auth/v1/admin/users/${id}` | Test cleanup |
| `apps/api/tests/db-performance.integration.test.ts:93` | `${supabaseUrl}/rest/v1/questions` | Performance check |

## Confirmed non-hits

- No `@supabase/supabase-js` import in `apps/web`, `packages/frontend`, `packages/domain`, or `packages/shared`.
- No `postgres_changes`, `.channel(`, or Supabase Realtime subscription.
- No Supabase Edge Functions.
- No Supabase cron, queues, or vector/search features.
- No Supabase password auth; Google OAuth only.
- No direct browser use of the anon key for data access.
