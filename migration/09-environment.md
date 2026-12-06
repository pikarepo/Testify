# 09 — Environment Variables

## Rules

- Never read, print, modify, or commit `.env` files. Templates only.
- The repo has no root `.env.example`; only `apps/web/.env.example`.
- `apps/api/.env` is loaded by `bun --env-file=apps/api/.env` and by the deploy workflow.
- No values are reproduced here; only names and classifications.

## Current API variables

| Variable | Read at | Classification | Target |
|---|---|---|---|
| `NODE_ENV` | `apps/api/lib/env.ts:35` | KEEP | Keep |
| `PORT` | `apps/api/lib/env.ts:36` | KEEP | Keep |
| `SUPABASE_URL` | `apps/api/lib/env.ts:37` | **REMOVE** | Replaced by local Postgres/Better Auth |
| `SUPABASE_SECRET_KEY` | `apps/api/lib/env.ts:38` | **REMOVE** | Deleted after cutover |
| `SUPABASE_ANON_KEY` | `apps/api/lib/env.ts:40` | **REMOVE** | Deleted after cutover |
| `APP_URL` | `apps/api/lib/env.ts:42` | KEEP | Public API/web origin; OAuth callback base |
| `CORS_ORIGIN` | `apps/api/lib/env.ts:43` | KEEP | Web origin(s) |
| `ADMIN_BOOTSTRAP_EMAILS` | `apps/api/lib/env.ts:44` | KEEP | First-admin promotion |
| `ALLOWED_EMAIL_DOMAINS` | `apps/api/lib/env.ts:45-47` | KEEP | Bootstrap default only; DB settings override |
| `REDIS_URL` | `apps/api/lib/env.ts:48` | KEEP | New Redis URL |
| `TRUST_PROXY` | `apps/api/lib/env.ts:49` | KEEP | Only behind a trusted proxy |
| `RATE_LIMIT_PREFIX` | `apps/api/lib/env.ts:50` | KEEP | Keep `physics:rl` through cutover |
| `RATE_LIMIT_ENABLED` | `apps/api/lib/env.ts:51` | KEEP | — |
| `RATE_LIMIT_WINDOW_MS` | `apps/api/lib/env.ts:52` | KEEP | — |
| `RATE_LIMIT_MAX` | `apps/api/lib/env.ts:53` | KEEP | — |
| `RATE_LIMIT_IP_MAX` | `apps/api/lib/env.ts:54` | KEEP | — |
| `RATE_LIMIT_OVERALL_MAX` | `apps/api/lib/env.ts:55` | KEEP | — |
| `RATE_LIMIT_AUTH_MAX` | `apps/api/lib/env.ts:56` | KEEP | — |
| `RATE_LIMIT_SUBMIT_MAX` | `apps/api/lib/env.ts:57` | KEEP | — |
| `RATE_LIMIT_FAIL_OPEN` | `apps/api/lib/env.ts:58` | KEEP | Decide explicitly for production |
| `EXAM_MAX_ATTEMPTS` | `apps/api/lib/exam-policy.ts:18` | KEEP | — |
| `EXAM_PASS_PERCENTAGE` | `apps/api/lib/exam-policy.ts:19` | KEEP | — |
| `EXAM_LATE_GRACE_SECONDS` | `apps/api/lib/exam-policy.ts:20` | KEEP | — |

## Current migration/deploy variables

| Variable | Read at | Classification | Target |
|---|---|---|---|
| `SUPABASE_DB_URL` | `scripts/apply-migrations.ts:42`, deploy workflow | **REPLACE** | `DATABASE_URL` for the self-hosted Postgres |
| `DATABASE_URL` | `scripts/apply-migrations.ts:42` fallback | KEEP | Preferred new name |
| `VPS_HOST` / `VPS_USER` / `VPS_SSH_KEY` / `VPS_REPO_PATH` | deploy workflow | KEEP | Deployment only |
| `DEPLOY_HOSTS` | deploy workflow | KEEP | Multi-host deployment |

The deploy workflow currently preflights Supabase by calling
`${SUPABASE_URL}/rest/v1/<table>` (`deploy.yml:78-94`) and applies migrations
only when `SUPABASE_DB_URL` exists (`deploy.yml:53-64`). Both must be rewritten
for Postgres before the cutover; otherwise the workflow either skips migrations
or checks the wrong database.

## Current web variables

| Variable | Read at | Classification | Target |
|---|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | `apps/web/lib/seo.ts:11` | KEEP | Canonical/sitemap |
| `API_ORIGIN` | `apps/web/next.config.ts:32` | KEEP | API rewrite target |
| `NEXT_PUBLIC_API_URL` | frontend `configureApiBaseUrl` fallback | KEEP (optional) | Direct browser API |
| `ALLOWED_DEV_ORIGINS` | `apps/web/next.config.ts:12` | KEEP (dev) | Next dev origins |
| `VERCEL_URL` | `apps/web/lib/seo.ts:12` | KEEP (Vercel) | Automatic |

## New variables required

| Variable | Purpose | Notes |
|---|---|---|
| `DATABASE_URL` | Postgres connection | Prefer a local socket or `127.0.0.1` with TLS off on the same host |
| `DATABASE_POOL_MAX` | Pool size | Start small (5–10) for one API process |
| `GOOGLE_CLIENT_ID` | Better Auth Google provider | From Google Cloud Console |
| `GOOGLE_CLIENT_SECRET` | Better Auth Google provider | Secret; never in docs |
| `BETTER_AUTH_SECRET` | Session signing/encryption | Generate a high-entropy secret |
| `BETTER_AUTH_URL` | Public auth base URL | Must match the registered callback |
| `STORAGE_DRIVER` | `local` or `s3` | Decision 6 |
| `STORAGE_ROOT` | Local storage root | Required for `local` |
| `S3_ENDPOINT` / `S3_REGION` / `S3_BUCKET` / `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | Object storage | Only for `s3` |

## Dev-only variables (do not deploy)

| Variable | Use |
|---|---|
| `BANK_SOURCE_DIR`, `BANK_OUT_DIR`, `BANK_SHUFFLE` | `scripts/build-catalog-bank.ts` |
| `CATALOG_IMPORT_FILE`, `CATALOG_IMPORT_APPLY` | `apps/api/scripts/seed-catalog.ts` |
| `API_BASE_URL` | Integration tests |
| `CATALOG_CONTENT_INTEGRATION` | Opt-in live content tests |

## Removal order

1. Add the new variables and verify the app boots with both old and new present.
2. Switch repositories/auth/storage to the new variables.
3. Run the full gate.
4. Remove `SUPABASE_*` from the runtime env.
5. Remove Supabase preflight from the deploy workflow.
6. Delete the old Supabase project only after the rollback window.

## Secrets handling

- Do not put real values in `migration/*.md`, tests, or logs.
- Do not overwrite `apps/api/.env` during execution; use `.env.local` or a process manager environment.
- The execution agent may create `.env.example` entries with placeholders, but must not create a real `.env`.
- Google client secret and `BETTER_AUTH_SECRET` are **human-supplied** and blocking for a full production cutover.
