# Go Quiz

Go Quiz is a quiz platform (Bun workspace) for running MCQ practice and timed graded tests across subjects, chapters, and midterms. It includes:

- **API**: Hono + Bun (`apps/api`), REST routes under `/api`, served with a React Router web SPA in production (`apps/web` build output).
- **Web app**: Next.js + React (`apps/web`) with a student workspace and an admin dashboard.
- **Mobile app**: Expo / React Native (`apps/mobile`) with student flows (practice, graded tests, content, progress).
- **Shared packages**: `packages/domain` (core logic/ports), `packages/shared` (Zod schemas), `packages/frontend` (API client + React Query hooks).

Auth is **Google sign-in only** via **Better Auth** (web OAuth redirect flow and mobile handoff). Data lives in **self-hosted PostgreSQL** (migrations in `supabase/migrations/`, applied by scripts/workflows). Redis is optional but recommended for rate limiting.

## Key features (high level)

**Students (web + mobile):**

- Browse catalog by semester/class/subject/chapter/topic (class-scoped via enrollment code or account class).
- **Practice mode**: untimed practice sets with immediate feedback in the UI (API returns practice questions as designed; guests complete locally where supported).
- **Graded tests**: timed attempts with autosave/resume, server-enforced deadlines, and attempt caps. Time is **seconds per MCQ × number of questions** (default **60 seconds per question**; e.g. **100 MCQs × 60 s = 100 minutes**), configurable by admins (see _Exam policy_).
- Results and progress views (attempt history, reports) depending on signed-in vs guest behavior (guests store data locally in supported clients).

**Guest access (class enrollment):**

- Students can enter an **admin-issued enrollment code** to access a class without creating an account first (where enabled). The backend re-validates access on class-scoped requests; guests do not create server attempts/reports in the same way as signed-in users.

**Admins:**

- Manage semesters, classes, subjects, chapters, topics, questions, content uploads, midterms, assignments.
- Enrollment codes (create/revoke/expiry/usage limits).
- Security/settings: allowed email domains (bootstrap via env, editable in DB), exam policy, rate limits, user/role management.
- Analytics: overview, student lists/reports, attempt inspection, exports (subject to API access rules).

**Safety/operations:**

- Rate limiting (Redis-backed sliding window with in-memory fallback in constrained cases).
- Role-based access (admin/student) and class access middleware.
- Migrations tracked/applied via `bun run migrations:*` (see `DEPLOY.md`).

## Monorepo layout (typical)

```
apps/
  api/        Hono API, Better Auth, domain modules under apps/api/modules/*
  web/        Next.js app (student + admin UI)
  mobile/     Expo app
packages/
  domain/     domain models/ports/use cases
  shared/     shared Zod/request DTOs
  frontend/   API SDK + React Query hooks
supabase/migrations/   SQL migrations (applied outside Supabase Cloud in this setup)
scripts/               migration helpers, validation scripts
```

## Prerequisites

- [Bun](https://bun.sh) (see `packageManager` in root `package.json`).
- A PostgreSQL database.
- Google OAuth Web client (for Google sign-in).
- Redis (recommended for production rate limiting).
- Optional: S3-compatible storage if you do not use local disk for uploads.

## Environment configuration

Copy example files and fill values (do not commit secrets).

- API: `apps/api/.env` — see [`apps/api/.env.example`](apps/api/.env.example) for the full template (database, Better Auth, Google, CORS/proxy, storage, Redis, admin bootstrap, rate limits, exam overrides).
- Web: `apps/web/.env.example` — `NEXT_PUBLIC_SITE_URL`, `API_ORIGIN` (or `NEXT_PUBLIC_API_URL` notes in that file).
- Mobile: `apps/mobile/.env.example` — `EXPO_PUBLIC_API_URL` (required; inlined at build time). Also optional `REACT_NATIVE_PACKAGER_HOSTNAME` for LAN dev.

Key API variables (names only; see example):

| Variable                                     | Purpose                                                                                                       |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                               | PostgreSQL connection string (migrations + runtime).                                                          |
| `BETTER_AUTH_SECRET`                         | Better Auth secret (e.g. `openssl rand -base64 32`).                                                          |
| `BETTER_AUTH_URL`                            | Public origin users see (must match Google OAuth redirect registration).                                      |
| `APP_URL`                                    | App origin used for auth flows (often same as `BETTER_AUTH_URL` in production).                               |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`   | Google Cloud OAuth Web client.                                                                                |
| `CORS_ORIGIN`                                | Comma/space-separated allowed origins for API (web/mobile origins as applicable).                             |
| `REDIS_URL`                                  | Rate limiting backend (optional but recommended).                                                             |
| `ADMIN_BOOTSTRAP_EMAILS`                     | Emails that become admin on first sign-in (bootstrap).                                                        |
| `ALLOWED_EMAIL_DOMAINS`                      | Optional bootstrap default; admins can manage in-app; empty often means allow all (subject to product rules). |
| `STORAGE_DRIVER`, `STORAGE_ROOT`, or S3 vars | File uploads (see example).                                                                                   |
| `TRUST_PROXY`, `TRUSTED_PROXY_HOPS`          | Set when behind a reverse proxy (rate limiting, forwarded headers).                                           |

## Google OAuth (Google Cloud Console) — keep this exact

For the current setup, use a **single OAuth Web application client** in Google Cloud Console:

- **Authorized JavaScript origins**: add only your production web origin, e.g. `https://go-quiz.duckdns.org` (no extra entries needed for the described setup).
- **Authorized redirect URIs**: add only the Better Auth callback used by this app:
  - `https://go-quiz.duckdns.org/api/auth/callback/google`
- **Do not** add a redirect URI like `https://.../api/auth/google` (that path starts sign-in in this app; Google redirects to the callback URI above).
- **Do not** add `goquiz://auth/callback` (or other custom schemes) in Google Cloud Console for this web OAuth client.

Mobile uses the API’s Google sign-in flow and a mobile handoff path as implemented in the app; the Google Console redirect list above is the production web callback. Adjust origins/redirects if your deployed domains differ.

## Local development (monorepo)

Install dependencies at repo root:

```bash
bun install
```

Typical commands (from root):

```bash
bun run dev          # runs API + web in parallel (see root scripts)
bun run typecheck    # API + frontend SDK (+ mobile typecheck per root script)
bun test             # Bun tests
```

API-only / web-only workspaces also have scripts under `apps/api` and `apps/web` (see their `package.json`).

### Migrations and database

Migrations live in `supabase/migrations/`. Common commands:

```bash
bun run migrations:verify   # verify migration flow (see script/docs)
bun run migrations:apply    # apply pending migrations (uses env as configured)
bun run db:preflight        # preflight checks (requires API env)
```

Production-style notes and a full runbook are in **[`DEPLOY.md`](DEPLOY.md)** (and the deploy workflow under `.github/workflows/`).

## Exam policy (timed graded tests)

- A graded attempt has a **server-computed deadline** based on the number of questions in that attempt.
- **Total time (minutes) = ceil(number of questions × seconds per question ÷ 60)**, minimum 1 minute.
- Default is **60 seconds per question** (so **100 questions = 100 minutes**).
- Admins configure **“Seconds per MCQ / question”** (range **5–600**) in the admin settings (exam policy). Changes affect attempts **started after** the change; existing attempts keep their stored expiry.
- Other exam controls (attempt limits, pass percentage, late grace, etc.) are managed in settings/API as documented in the admin UI and `apps/api/.env.example`.

Practice mode is separate (untimed in normal flow; answers/behavior follow the API contract for practice endpoints).

## API overview

The API is exposed under `/api/*` (plus `GET /health`). Routes are mounted in `apps/api/routes/index.ts` and module routers (auth, catalog, enrollment, quiz, attempts, analytics, admin settings). For exact paths and payloads, use the route files and shared DTOs in `packages/shared`.

Notable areas include:

- `GET /health`
- Auth: Google start/callback-style flows, session refresh/logout/me, role/user management (admin)
- Catalog: semesters, classes, subjects, chapters, topics, midterms, content, assignments
- Enrollment codes: admin CRUD + verify/join flows (subject to current implementation)
- Quiz/practice and attempts (start, progress autosave, abandon, submit, history)
- Analytics (admin/student reports, exports)

## Frontend SDK (`packages/frontend`)

`packages/frontend` provides a configured HTTP client, services, and React Query hooks for the API (auth, quiz, attempts, analytics, catalog/enrollment/settings, etc.). Web and mobile consume these packages in the monorepo.

## Verification (recommended before pushing)

From repo root:

```bash
bun run typecheck
bun test
bunx biome check <changed-files>   # or run project Biome command as configured
```

For the mobile workspace, you may also run checks such as `npx expo-doctor` in `apps/mobile` when relevant (Expo SDK/Metro warnings can be environment-specific).

## CI / deployment (summary)

- Pushing to **`test`** is used for ongoing development in this repo’s workflow (per project notes). Only pushes to **`main`** deploy production via GitHub Actions (see repository workflows and [`DEPLOY.md`](DEPLOY.md)).
- Production deployments require applying migrations in the correct order and ensuring required env/secrets are set (see `DEPLOY.md`).

## Notes

- This repository has had recent changes around auth resilience (e.g. ensuring profiles on mobile exchange) and per-question exam timing; prefer reading the code and migration `0034_exam_seconds_per_question.sql` for the authoritative behavior.
- Some historical docs elsewhere may mention older stacks (e.g. Supabase-hosted auth patterns); this README reflects the current **Better Auth + self-hosted PostgreSQL** setup described in `apps/api/.env.example` and code.

## License

Proprietary / private unless a license file is added to the repository.
