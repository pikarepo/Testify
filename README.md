# go-quiz

A working Hono API + browser test application for applied-physics MCQs. Students practise
with instant feedback or take graded tests; every graded answer is stored and broken down by
topic, concept and difficulty for the instructor.

Built in the same shape as the existing `hono_backend` project: Bun workspace, 4-layer DDD
modules (domain → infrastructure → application → presentation), Supabase Google auth, shared
Zod base DTOs copied from that project.

## Database choice: Supabase Postgres, not MongoDB

Use **SQL (Supabase Postgres)** for this application:

- Auth already lives in Supabase, so `profiles.id` references `auth.users(id)` directly.
- Results are inherently relational: one attempt has many responses, with constraints
  (`unique (attempt_id, question_id)`, `selected_option between 0 and 3`).
- Instructor analytics are aggregations (`GROUP BY concept/category/difficulty`), which SQL
  handles natively and can be pushed into views/materialized views later.
- Grading needs the attempt update and all response inserts to succeed together. The
  `submit_attempt` SQL function does that in one transaction.
- MongoDB fits a document-shaped catalog (as in the reference project's product data), not a
  fixed result ledger.

The repository pattern keeps this swappable: replacing `AttemptRepository` with a Mongo
adapter would not touch the domain or application layers. Auth remains Supabase either way.

## Layout

```
apps/api
  index.ts                  Hono server + static web app
  composition-root.ts       module wiring + actor resolution
  core/                     BaseController, Hono env types
  errors/                   API error envelope
  middleware/               Supabase auth, admin guard, Redis sliding-window limiter
  lib/                      env, lazy Supabase/Redis clients, security settings cache
  modules/
    auth/                   Google OAuth/refresh/logout/me/role
    quiz/                   blueprint, practice selection, bank stats
    attempt/                start, submit, my attempts, result detail
    analytics/              admin overview, student list/report, attempt detail
    settings/               admin-managed email domains + rate-limit settings
  data/question-bank/       17 categories + 250 validated questions (4 parts)
packages/domain             aggregates, value objects, ports, pure analytics
packages/shared             base DTOs (copied) + request schemas + bank schema
packages/frontend           React Query SDK: services + hooks for every API route
supabase/migrations         profiles/attempts/responses + RLS + atomic submit RPC + app settings
web                         student app + admin dashboard (vanilla HTML/CSS/JS)
scripts                     question-bank validation
```

## Setup

```bash
bun install
cp .env.example .env        # fill SUPABASE_URL + SUPABASE_SECRET_KEY + SUPABASE_ANON_KEY + APP_URL
```

1. Create a Supabase project.
2. Run `supabase/migrations/0001_init.sql`, `supabase/migrations/0002_exam_controls.sql`, then
   `supabase/migrations/0003_app_settings.sql` in the SQL editor.
3. Enable Google sign-in:
   - Google Cloud Console → create an OAuth **Web application** client. Add the authorized
     redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`.
   - Supabase Dashboard → Authentication → Providers → Google: enable it and paste the client
     ID and secret.
   - Authentication → URL Configuration: set **Site URL** to `APP_URL`, and add
     `${APP_URL}/` plus `${APP_URL}/admin` to **Redirect URLs** (for local development that is
     `http://localhost:8000/` and `http://localhost:8000/admin`).
4. Set `SUPABASE_ANON_KEY` (the publishable key, not the service key) and `APP_URL` in `.env`.
   The service-role key stays server-only; the publishable key is safe in the OAuth URL.
5. Set `ADMIN_BOOTSTRAP_EMAILS=you@example.com` before that account's first Google sign-in,
   or promote afterwards:

```sql
update public.profiles set role = 'admin' where email = 'you@example.com';
```

6. Optional but recommended for a shared deployment: set `REDIS_URL` to any Redis-compatible
   instance. Without it the limiter uses a per-process memory fallback.
7. Start the app:

```bash
bun run dev            # http://localhost:8000
```

`bun run dev` runs the API without `--watch`. Restart it after code changes. The optional
`bun run dev:watch` can leave stale children holding port 8000 with old environment values,
which causes RLS errors on profile creation. `SUPABASE_SECRET_KEY` must be a service-role
key (`sb_secret_...` or a JWT with `role: service_role`); using the anon/publishable key
will be rejected at startup.

Student app: `http://localhost:8000/` · Instructor dashboard: `http://localhost:8000/admin`

After the first admin sign-in, open **Admin → Access & rate limits** to restrict student email
domains and tune the limiter. Admin settings override the corresponding environment defaults
once saved.

Practice mode works without Supabase credentials. Google sign-in, graded attempts and analytics
return `503 SERVICE_UNAVAILABLE` until the Supabase env vars are present. There are no password
sign-up or sign-in routes.

## API

All responses use `{ success, data }` or `{ success, error: { code, message, issues? } }`.

| Method | Path                                    | Access                               | Purpose                                                                    |
| ------ | --------------------------------------- | ------------------------------------ | -------------------------------------------------------------------------- |
| GET    | `/health`                               | public                               | Liveness + whether Supabase/Google are configured                          |
| GET    | `/api/auth/google?next=/`               | public                               | Redirect to Supabase Google OAuth; `next` is `/` or `/admin`               |
| POST   | `/api/auth/refresh`                     | public                               | Refresh an expired access token                                            |
| POST   | `/api/auth/logout`                      | student/admin                        | Revoke the current token                                                   |
| GET    | `/api/auth/me`                          | student/admin                        | Current profile                                                            |
| PATCH  | `/api/auth/users/:id/role`              | admin                                | Promote/demote a user                                                      |
| POST   | `/api/enrollment/verify`                | public (rate-limited)                | Verify a class enrollment code; returns class info, never the code         |
| POST   | `/api/enrollment/join`                  | authenticated student (rate-limited) | Bind a code's class to a signed-in student who has no class yet            |
| GET    | `/api/quiz/blueprint`                   | public + class access                | Categories, weights, question counts                                       |
| GET    | `/api/quiz/practice?count=&categories=` | public + class access                | Practice set **with** answers (guests grade locally)                       |
| GET    | `/api/quiz/admin/stats`                 | admin                                | Bank distribution                                                          |
| POST   | `/api/attempts`                         | student/admin                        | Start a graded attempt (answers withheld, deadline + attempt cap enforced) |
| GET    | `/api/attempts/active`                  | student/admin                        | Live attempt with saved draft answers, for resume                          |
| PUT    | `/api/attempts/:id/progress`            | owner                                | Autosave selected options while the test is live                           |
| POST   | `/api/attempts/:id/abandon`             | owner                                | Quit a live attempt; soft-voided for audit, does not consume an attempt    |
| POST   | `/api/attempts/:id/submit`              | owner                                | Grade + persist responses (expired attempts are refused)                   |
| GET    | `/api/attempts/my`                      | student/admin                        | Every own attempt: submitted, in progress, and voided                      |
| GET    | `/api/attempts/:id`                     | owner                                | Own attempt + full question-by-question review after submission            |
| GET    | `/api/analytics/overview`               | admin                                | Class KPIs, topic/difficulty accuracy, weakest concepts                    |
| GET    | `/api/analytics/students`               | admin                                | Student list with averages                                                 |
| GET    | `/api/analytics/me/report`              | signed-in                            | Own concept/category/difficulty report                                     |
| GET    | `/api/analytics/attempts`               | admin                                | All attempts, paginated; filters `studentId`, `status`, `includeVoided`    |
| GET    | `/api/analytics/export.csv`             | admin                                | CSV export of attempts with the same filters                               |
| GET    | `/api/analytics/students/:id/attempts`  | admin                                | Every attempt for one student, including live and voided                   |
| GET    | `/api/analytics/students/:id/report`    | admin                                | Full concept/category/difficulty report                                    |
| GET    | `/api/analytics/attempts/:id`           | admin                                | One attempt with every response                                            |
| POST   | `/api/analytics/attempts/:id/extend`    | admin                                | Add minutes to a live attempt                                              |
| POST   | `/api/analytics/attempts/:id/void`      | admin                                | Void an attempt; excluded from analytics, kept in the audit trail          |
| GET    | `/api/admin/settings`                   | admin                                | Allowed student email domains + live rate-limit settings                   |
| PATCH  | `/api/admin/settings`                   | admin                                | Save settings; applied on the next request                                 |
| GET    | `/api/admin/enrollment-codes`           | admin                                | List generated class codes with usage and status                           |
| POST   | `/api/admin/enrollment-codes`           | admin                                | Generate a unique code for a class (optional expiry/usage cap)             |
| PATCH  | `/api/admin/enrollment-codes/:id`       | admin                                | Rename, activate/deactivate, change expiry or usage cap                    |
| DELETE | `/api/admin/enrollment-codes/:id`       | admin                                | Delete a code; guest access is re-checked on every request                 |

Attempt start uses weighted selection: the requested length is allocated across the chosen
categories by weight (largest remainder), then spread across difficulty buckets. Grading happens
server-side from the question bank snapshot stored on the attempt.

## Guest students and optional authentication

Student pages and student content APIs are public. Signing in is optional; class
access is still required for class-specific material.

| Feature                             | Guest student                                        | Authenticated student                     |
| ----------------------------------- | ---------------------------------------------------- | ----------------------------------------- |
| Student routes                      | Public                                               | Public                                    |
| Class enrollment                    | Admin-issued enrollment code                         | Existing account classroom                |
| Class verification                  | Backend re-validates the code on every class request | Backend uses the profile's class          |
| Content (questions, papers, notes)  | Backend API, scoped to the verified class            | Backend API, scoped to the enrolled class |
| Reports, progress, attempts         | IndexedDB in this browser only                       | Server storage and sync                   |
| Offline                             | Downloaded content + app shell cached locally        | Existing server-backed behavior           |
| Student activity sent to the server | None                                                 | Yes                                       |

- **Class verification** — `POST /api/enrollment/verify` checks the code, atomically
  consumes one use, and returns the class and semester. The browser stores only that
  class record and the code; every later class request sends
  `X-Class-Enrollment-Code`. The API resolves the class from the code itself and never
  trusts a class id or name from the client. A locally altered class id therefore
  cannot widen access.
- **Signing in later** — a signed-in student with no class can enter the same code in
  the class gate. `POST /api/enrollment/join` validates and consumes it, then binds the
  class and semester to the account through the existing one-time classroom assignment;
  the normal account workflow takes over immediately. If the account already has a
  class, no code use is consumed and the existing no-switching rule applies.
- **Codes** — generated in the admin panel (**Enrollment codes**) or with the admin API.
  Codes are uppercase, unique, readable (`GQ-XXXX-XXXX`), revocable, and may have an
  expiry and a usage cap. Verification is rate-limited per IP. Usage caps limit _new_
  enrollments; a guest who already verified keeps content access until the code is
  deactivated or expires, at which point the next request clears the local class and
  asks for a current code. Codes are never included in public class listings and are
  not sign-in credentials.
- **Guest data** — graded attempts, drafts, reports, progress and offline downloads are
  written to IndexedDB (`go-quiz-guest-data`) and graded with the same domain aggregate
  and report builders as the server. No guest POST/PUT creates an attempt, response or
  report on the backend. Signing in switches to the server workflow without uploading
  guest data.
- **Offline** — in production a small service worker caches the app shell and public
  catalog/quiz GET responses; guest file downloads are stored as bytes in IndexedDB and
  can be reopened from **Study content → Available offline**. Guest activity is never
  queued for later sync.
- **Security** — class-scoped APIs reject both a missing code and a revoked/expired
  code; admin and analytics routes still require a bearer token and the admin role;
  guest attempts never exist server-side; the existing authorization rules for
  authenticated students are unchanged.

## Google-only authentication

There is no password login. `GET /api/auth/google?next=/` builds the Supabase authorize URL and
redirects the browser to Google. Supabase returns the browser to the allowed `APP_URL` path with
the session tokens in the URL fragment; the web app and SDK remove the fragment, verify the
access token with `GET /api/auth/me`, and store the session under the usual key. `next` only
accepts `/` or `/admin`, so the endpoint cannot be used as an open redirect.

- The first Google sign-in creates the `auth.users` row and the profile trigger creates
  `profiles`. If the email is in `ADMIN_BOOTSTRAP_EMAILS`, the actor resolver promotes it on the
  next authenticated request.
- `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/auth/me` and the admin role route
  are unchanged. The access token is still a Supabase bearer token.
- Google handles account recovery, so there is no password-reset flow to build or secure.
- If Google returns an error, it is shown in the sign-in dialog/gate and the URL fragment is
  cleared.

### Allowed email domains

The admin dashboard stores an exact-domain allowlist in `public.app_settings`. When the list is
non-empty, a non-admin profile whose email domain is not listed receives `403` from every
authenticated API route, including `GET /api/auth/me`, so the OAuth callback cannot establish a
usable session. Administrators bypass the list so a bad domain configuration cannot lock out
the dashboard. An empty list allows every Google account; `ALLOWED_EMAIL_DOMAINS` is only the
bootstrap default until an admin saves settings. Domain matching is case-insensitive and exact,
so `superior.edu.pk` does not automatically include `mail.superior.edu.pk`.

## Rate limiting

Every `/api/*` request passes through a Redis-backed sliding-window limiter. Each accepted
request is a member in a sorted set scored by timestamp; one Lua script atomically removes
expired members, checks the window, inserts the new member and refreshes the key TTL. Parallel
requests therefore cannot overrun the limit.

- Buckets: `auth` (30/min default), general `api` (120/min), and `attempt-submit` (10/min per
  signed-in student). Keys combine the policy name with the profile id when authenticated,
  otherwise the client IP.
- Headers: `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset`, `RateLimit-Policy`, and
  `Retry-After` on `429`. A rejected request returns
  `{ success: false, error: { code: "RATE_LIMITED", message } }`.
- Redis is optional: set `REDIS_URL` (any Redis-compatible URL, including `rediss://`). Without
  it, or if Redis errors, the middleware falls back to an in-process memory window. Memory
  counters are not shared across instances; use Redis for a multi-instance deployment.
- The admin dashboard can disable limiting or change the window and all three limits. Values
  are cached in the API and refreshed at startup, after every save, and every 30 seconds.
- Set `TRUST_PROXY=true` only when a trusted reverse proxy sets `X-Forwarded-For`; otherwise the
  limiter uses the socket address so clients cannot spoof their IP. `RATE_LIMIT_FAIL_OPEN=false`
  returns `503 RATE_LIMIT_UNAVAILABLE` instead of using the memory fallback when Redis fails.

## Database migrations on deploy

Each server owns its own Supabase project, so migrations are applied by the server itself with its
own credentials: `.github/workflows/deploy.yml` runs on every push to `main`, SSHes to the host,
and applies pending migrations **before** it stops the running app. If a migration fails the deploy
aborts there and the previous build keeps serving — the app is never stopped to wait on a migration.

Before touching the running process the deploy also preflights the database through the API's own
Supabase keys: if `profiles`, `blocked_users`, `security_settings` or `questions` is missing (an empty
project, or migrations skipped), it aborts with the old build still serving instead of restarting into
a crash loop. If the new build does start but never passes its health check, the job checks out the
previous commit, rebuilds it and restarts it, then reports the deploy as failed.

Set this once per server in `apps/api/.env`:

```bash
# Project Settings → Database → Connection string → "Session pooler". Needs the database password.
SUPABASE_DB_URL=postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require
```

Use the **session pooler**, not `db.<project-ref>.supabase.co`. Newer Supabase projects publish that
direct host as IPv6-only, so a VPS without IPv6 fails with `ECONNREFUSED` / `Failed to connect`. The
pooler is IPv4, expects the username `postgres.<project-ref>` (not plain `postgres`) and requires TLS.
The region is in Project Settings → General; `tenant/user not found` means the region is wrong.

`SUPABASE_SECRET_KEY` (the service-role API key) cannot create tables — it only reaches PostgREST,
so it is not a substitute. Until `SUPABASE_DB_URL` exists the deploy prints a warning, skips
migrations, and still deploys the new build unchanged.

Commands (run on a server, or against a staging database):

| Command                                 | What it does                                                                |
| --------------------------------------- | --------------------------------------------------------------------------- |
| `bun run migrations:apply`              | Applies files not yet recorded in `public.schema_migrations`                |
| `bun run migrations:apply -- --dry-run` | Lists what would be applied; writes nothing                                 |
| `bun run migrations:verify`             | Builds a throwaway Postgres, applies the whole set twice, checks the result |

- Each file runs in its own transaction; a failure leaves the database on the previous file, never
  half-applied. A Postgres advisory lock serialises concurrent deploys against one database.
- Applied files are recorded with a SHA-256 checksum. Editing a migration that already ran fails the
  deploy with the offending filenames — add a new migration instead.
- **Several servers:** set the repository variable `DEPLOY_HOSTS` to a JSON array of hosts
  (`["203.0.113.10", "server2.example.com"]`); the job runs once per host, sequentially, with the
  same `VPS_USER`/`VPS_SSH_KEY` and checkout path. Each host migrates its own database. Leave it
  unset and the workflow targets `VPS_HOST` alone.

## Standardised test controls

A graded test is not an open practice set: the API enforces one live attempt per student, a
deadline, and a cap on graded attempts. The deadline is one minute per question, so 100
questions get 100 minutes — it is derived from the attempt's question count on the server and
is not configurable, so no environment value can impose a flat limit on a long test. 3
attempts, 50% pass mark and a 60-second network grace period are the other defaults. Override
them with `EXAM_MAX_ATTEMPTS`, `EXAM_PASS_PERCENTAGE` and `EXAM_LATE_GRACE_SECONDS`. The
policy is
returned by `GET /api/quiz/blueprint` and on every attempt start, so the client can show the
same rules the server enforces.

- **Resume + autosave** — answers selected during a live attempt are sent to
  `PUT /api/attempts/:id/progress`. `GET /api/attempts/active` returns the questions plus those
  saved selections, so a refresh or crash does not lose work.
- **Deadline** — `expiresAt` is stored on the attempt. Saves and submissions after the deadline
  plus grace are refused; an instructor can add time with `POST /api/analytics/attempts/:id/extend`.
  The browser auto-submits when the countdown reaches zero.
- **Attempt cap** — only submitted, non-voided attempts count. Starting a test with no attempts
  left returns `409` with a message to contact the instructor. Quitting a live attempt calls
  `POST /api/attempts/:id/abandon`, which soft-voids it so the student is not stranded.
- **Instructor override** — extend a live attempt or void any attempt. Voiding does not delete
  evidence; it flags `voidedAt`, excludes the attempt and all of its responses from analytics,
  and keeps the reason in the student's history.
- **Student isolation** — `GET /api/attempts/:id`, the autosave route and submit all check the
  owner. A student receives `403` for another student's attempt; only `GET /api/analytics/me/report`
  is exposed to students. Admin routes are guarded by the role middleware.
- **Full review after submission** — both the owner route and the admin detail route return every
  question with its options, the student's selected option, the correct option, and
  `isCorrect`, so the whole paper can be reviewed question by question. The in-progress route
  never exposes `correctOption`.

## Frontend SDK (`packages/frontend`)

Same shape as the reference project: `adapters → lib → modules`, with one service and one
React Query hook set per API module. Every route is covered:

| Module     | Hooks                                                                                                                                                                                         |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| auth       | `beginGoogleSignIn` `completeGoogleSignIn` `useCompleteGoogleSignIn` `useLogout` `useMe` `useSetRole`                                                                                         |
| quiz       | `useQuizBlueprint` `usePracticeQuestions` `useBankStats`                                                                                                                                      |
| attempts   | `useStartAttempt` `useActiveAttempt` `useSaveProgress` `useAbandonAttempt` `useSubmitAttempt` `useMyAttempts` `useAttemptDetail`                                                              |
| analytics  | `useAnalyticsOverview` `useStudents` `useInfiniteStudents` `useAllAttempts` `useStudentReport` `useMyReport` `useStudentAttempts` `useAdminAttemptDetail` `useExtendAttempt` `useVoidAttempt` |
| enrollment | `useVerifyEnrollmentCode` `useEnrollmentCodes` `useCreateEnrollmentCode` `useUpdateEnrollmentCode` `useDeleteEnrollmentCode`                                                                  |
| settings   | `useSecuritySettings` `useUpdateSecuritySettings`                                                                                                                                             |

```tsx
import { QueryClientProvider } from '@tanstack/react-query';
import {
  beginGoogleSignIn,
  configureApiBaseUrl,
  queryClient,
  useCompleteGoogleSignIn,
  useMyAttempts,
  usePracticeQuestions,
  useQuizBlueprint,
  useStudentReport,
} from 'frontend';

configureApiBaseUrl('http://localhost:8000/api'); // defaults to same-origin /api

function Login() {
  return <button onClick={() => beginGoogleSignIn('/')}>Continue with Google</button>;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <PhysicsTest />
    </QueryClientProvider>
  );
}
```

- **HTTP client** sends `credentials: 'include'` on every request, relies on the Better Auth
  httpOnly cookie, and unwraps `{ success, data }` / `{ data, meta }` into typed values.
  Failures are `HttpError` with the API `code`, `message` and `issues`
  (plus `isValidationError` / `isAuthError`).
- **Auth adapter** caches only the non-sensitive profile; the session itself stays in the
  httpOnly `better-auth.session_token` cookie. Swap the profile cache with
  `configureAuthAdapter`.
- **Query client** retries network/5xx errors twice and never auto-retries mutations.
  Sign-in/sign-out clear the cache so one student never sees another's cached data.
- Admin hooks map the page-based envelope (`meta.hasNextPage`) through
  `useInfiniteStudents`; `useAllAttempts` exposes the filtered attempt ledger.
- Student hooks expose the same review the HTML app uses: `useMyAttempts` for the list,
  `useAttemptDetail` for the question-by-question paper, and `useMyReport` for concept gaps.

## Question bank

`apps/api/data/question-bank/` holds the categories and four question parts (250 total).
Every question has one correct option, four parallel options, a topic, a named concept, a
difficulty and a type (`conceptual`, `scenario`, `application`, `analytical`).

```bash
bun run validate:bank
```

The validator fails on duplicate ids/prompts, unknown categories, weight totals other than
100%, wrong option counts or invalid answer indexes. It prints category, difficulty and type
distributions. To add questions, append to the matching part and keep ids sequential; the API
validates the whole bank at startup.

Counts are editable: change `weightPercent` in `categories.json` (sum must remain 100) and
attempts rebalance automatically.

## Deploying `main` to the VPS

Every push to `main` triggers `.github/workflows/deploy.yml`. The workflow pulls the new
commit on the VPS, rebuilds both apps and restarts the production stack. It never starts a
dev server.

- `bun run build` bundles the API with Bun and builds the web app with Next.js.
- `bun run start:all` starts both built servers (`start:api` and `start:web`).
- The VPS crontab also starts `bun run start:all` after reboot.
- Combined production logs are written to `~/go-quiz-production.log`.

Required repository secrets: `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY` and `VPS_REPO_PATH`.

## Deploying the Next.js app to Vercel

Deploy only `apps/web`; the Bun/Hono API stays on its own host.

1. Import `https://github.com/pikarepo/Testify.git` into a new Vercel project.
2. Set **Root Directory** to `apps/web` and leave **Framework Preset** as Next.js.
   `apps/web/vercel.json` already installs from the monorepo root so the
   `app-frontend` / `app-shared` workspace packages resolve.
3. Add an environment variable `API_ORIGIN` pointing to your hosted API, for example
   `https://go-quiz-api.duckdns.org`. The Next.js rewrites forward `/api/*` to that
   origin, so the browser only talks to the Vercel domain and no CORS setup is needed.
   See `apps/web/.env.example` for the exact format.
4. Add the Vercel domain to the API's `APP_URL` / Supabase redirect allowlist.

If `API_ORIGIN` is missing, the site builds but API calls proxy to `localhost:8000`
and fail. No API code is deployed to Vercel.

## Search visibility

The web app generates `/sitemap.xml` and `/robots.txt` automatically. Only the public
home, privacy and terms pages are in the sitemap; signed-in pages are disallowed in
`robots.txt` and marked `noindex` in their metadata.

1. Set `NEXT_PUBLIC_SITE_URL` to the production domain (for example
   `https://go-quiz.example.com`). Without it, Vercel's own URL is used, and local
   development falls back to `http://localhost:3000`. Canonical links, Open Graph
   URLs and the sitemap are built from this value.
2. After deploying, open `/sitemap.xml` and `/robots.txt` to confirm the URLs are
   correct, then submit the sitemap in Google Search Console.
3. The home page includes `WebSite` structured data and an app icon; legal pages
   have their own descriptions and canonical URLs.

## Notes and limitations

- Guest graded tests are selected by the API but graded in the browser, so the guest can
  inspect the downloaded answers. That is inherent to offline/local grading; guest
  attempts are practice evidence for the student, not a proctored assessment.
- The guest enrollment code is stored in `localStorage` so the API can re-verify it; it
  is a class-access secret, not a session. Clearing site data (or **Settings → Change
  class**) removes it. A student with the code can reach the class content, so rotate
  codes after sharing them broadly.
- Guest reports and attempts survive refreshes and offline use but not clearing browser
  storage, and they are not visible to instructors.
- The offline service worker is registered in production builds only, to avoid stale
  caches during development.
- Code usage counts verifications, not individual content requests; the cap limits how
  many students can enrol with a code, not how much they study.

- Practice answers are returned by the practice endpoint on purpose; graded attempts never
  expose `correctOption` until submission.
- OAuth tokens arrive in the URL fragment, are immediately cleared by the callback handler,
  and are stored in `localStorage` (CSP restricts scripts to same-origin). For a production
  deployment move sessions to httpOnly cookies.
- Authentication is Google-only. Existing password accounts cannot sign in through this API;
  account recovery is handled by Google, not by a password-reset flow.
- The domain allowlist blocks API access after Google authentication, not the Google account
  itself; no profile data is returned to a disallowed student. Admins always bypass the list.
- Redis is the shared limiter backend; the memory fallback is per process and is intended for
  development or a single-instance deployment.
- The Supabase redirect allowlist must contain `APP_URL/` and `APP_URL/admin`. OAuth will fall
  back to the Site URL if either is missing.
- Deadlines are enforced by the API, but submission itself is client-driven: if a browser is
  closed at the deadline the attempt stays live until the student returns or an instructor
  extends/voids it. A scheduled auto-submit worker would close that gap.
- Autosaved drafts are selected options, not a graded submission; analytics only include
  submitted attempts. Voided attempts remain visible in history and in the admin audit trail.
- The admin dashboard loads all students/responses and slices in the application layer. It is
  sized for a class, not a multi-tenant institution; move aggregation into SQL views when that
  changes.
- No browser automation was available in this environment; the UI is verified by static JS
  syntax checks and HTTP smoke tests of the served pages/endpoints.

## Verification

```bash
bun run typecheck      # API + frontend SDK, strict TS
bun test               # domain, rate-limit and security-settings tests
bun run validate:bank  # 250-question integrity report
```
