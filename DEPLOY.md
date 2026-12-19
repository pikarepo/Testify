# Deploying Testify to the VPS (self-hosted stack)

This is the server-side runbook for running the app **without Supabase**: a Bun
API, a Next.js web app, local PostgreSQL, and Redis, behind the existing TLS
reverse proxy.

Only a push to `main` (or a manual `workflow_dispatch`) triggers
`.github/workflows/deploy.yml`. Pushes to other branches never deploy.

The deploy job, in order:

1. verifies `apps/api/.env` exists and sets `DATABASE_URL`
2. `bun install --frozen-lockfile`
3. `bun run migrations:apply` — aborts before touching the running stack
4. `bun run db:preflight` — read-only schema/storage check
5. `bun run build`
6. stops the stack, starts `bun run start:all`, health-checks it for up to 90s
7. on failure, checks out the previous commit, rebuilds and restarts it

---

## 0. Audit the server first (copy-paste)

Run these on the VPS. Each line prints a value when the dependency exists and
nothing/`missing` when it does not. Nothing here prints a secret.

```bash
cd /home/abdul/Testify

echo "== runtime =="
command -v bun      && bun --version || echo "missing bun"
command -v node     && node --version || echo "missing node (optional)"
command -v git      && git --version || echo "missing git"

echo "== postgres =="
command -v psql      && psql --version || echo "missing psql"
systemctl is-active postgresql || echo "postgresql not active"
sudo -u postgres psql -Atc "select version()" || echo "cannot query postgres"

echo "== redis =="
command -v redis-cli && redis-cli ping || echo "missing redis"

echo "== deploy tooling used by the workflow =="
for cmd in curl ss pgrep setsid nohup; do
  command -v "$cmd" >/dev/null && echo "$cmd ok" || echo "$cmd missing"
done

echo "== repo / env (names only, no values) =="
git rev-parse --abbrev-ref HEAD
git log -1 --oneline
test -f apps/api/.env && echo "apps/api/.env present" || echo "apps/api/.env MISSING"
grep -Eo '^(export )?[A-Z0-9_]+=' apps/api/.env 2>/dev/null | tr -d '=' \
  | sed 's/^export //' | sort | tr '\n' ' '; echo

echo "== database target and schema =="
# Uses the server's own env file; prints only host/db, then the table count.
set -a; . apps/api/.env; set +a
psql "$DATABASE_URL" -Atc "select current_database() || ' @ ' || inet_server_addr()" \
  || echo "DATABASE_URL cannot connect"
psql "$DATABASE_URL" -Atc "select count(*) from information_schema.tables where table_schema='public'" \
  || echo "no public schema yet"

echo "== storage =="
test -n "${STORAGE_ROOT:-}" && echo "STORAGE_ROOT=$STORAGE_ROOT" || echo "STORAGE_ROOT not set"
test -w "${STORAGE_ROOT:-/nonexistent}" && echo "storage writable" || echo "storage NOT writable"

echo "== listening ports =="
ss -ltnp | grep -E ':(3000|8000|5432|6379)\b' || echo "no app ports listening"

echo "== public entry point =="
curl -fsS https://go-quiz.duckdns.org/practice >/dev/null && echo "public site ok" || echo "public site DOWN"
curl -fsS http://127.0.0.1:8000/health || echo "API health unreachable"
```

Expected on a ready server: `bun 1.3.x`, active PostgreSQL 16/17, `PONG`,
all five tools present, `apps/api/.env present` with `DATABASE_URL` in the key
list, 25+ public tables, a writable storage root, `:3000`/`:8000` listening, and
public site ok.

## 1. Install the missing system packages

```bash
sudo apt update
sudo apt install -y postgresql postgresql-contrib redis-server \
  git curl ca-certificates iproute2 procps util-linux

# Bun (if `bun --version` failed)
curl -fsSL https://bun.sh/install | bash
export PATH="$HOME/.bun/bin:$PATH"
bun --version   # must satisfy packageManager: bun@1.3.14

# Only if `next start` under Bun misbehaves later: Node 22 for the web app.
# curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
# sudo apt install -y nodejs

sudo systemctl enable --now postgresql redis-server
```

## 2. Create the database and role (once)

Use **one role** for migrations and runtime. The migrations revoke
`anon`/`authenticated`; if you migrate as `postgres` and run as another role you
will hit permission errors.

```bash
sudo -u postgres psql <<'SQL'
CREATE ROLE testify LOGIN PASSWORD 'REPLACE_WITH_A_LONG_PASSWORD';
CREATE DATABASE testify OWNER testify;
SQL

sudo -u postgres psql -d testify -c 'CREATE EXTENSION IF NOT EXISTS pgcrypto;'
```

If the database already exists from a restore, skip creation and only verify:

```bash
sudo -u postgres psql -d testify -Atc "select current_user, current_database();"
sudo -u postgres psql -d testify -Atc "select extname from pg_extension where extname='pgcrypto';"
```

## 3. Storage for uploads

Uploads are files on disk, not rows. They need their own backup.

```bash
sudo mkdir -p /var/lib/testify/storage
sudo chown -R "$USER":"$USER" /var/lib/testify/storage
chmod 750 /var/lib/testify/storage
```

## 4. Fill in `apps/api/.env`

`apps/api/.env` is git-ignored and is loaded by `start:api`, migrations, the
preflight, and the deploy workflow.

```bash
cd /home/abdul/Testify
cp apps/api/.env.example apps/api/.env
chmod 600 apps/api/.env
$EDITOR apps/api/.env
```

Required for a working production stack:

| Variable                                    | Value / source                                    |
| ------------------------------------------- | ------------------------------------------------- |
| `DATABASE_URL`                              | `postgresql://testify:…@127.0.0.1:5432/testify`   |
| `BETTER_AUTH_SECRET`                        | `openssl rand -base64 32` (one value, keep it)    |
| `BETTER_AUTH_URL`                           | `https://go-quiz.duckdns.org`                     |
| `APP_URL`                                   | `https://go-quiz.duckdns.org`                     |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google Cloud OAuth client                         |
| `CORS_ORIGIN`                               | `https://go-quiz.duckdns.org`                     |
| `TRUST_PROXY`                               | `true` (the reverse proxy sets `X-Forwarded-For`) |
| `STORAGE_DRIVER`                            | `local`                                           |
| `STORAGE_ROOT`                              | `/var/lib/testify/storage`                        |
| `REDIS_URL`                                 | `redis://127.0.0.1:6379`                          |
| `ADMIN_BOOTSTRAP_EMAILS`                    | your admin Google email                           |
| `NODE_ENV`                                  | `production`                                      |

Do **not** set `RATE_LIMIT_ENABLED=false` in production.

Remove the old `SUPABASE_*` keys once the cutover is done.
`migrations:apply` prefers `DATABASE_URL` and refuses to run if it and a
`SUPABASE_DB_URL` disagree.

Validate the file without printing secrets:

```bash
bun run db:preflight
```

A healthy result ends with `preflight: ok`, `... required tables present`, and
`pgcrypto present`. Before the first migration it will correctly fail on the
missing tables — that is the next step.

## 4.5 Supabase platform shim (one-time, self-hosted Postgres only)

The migrations were written against Supabase's platform schema (`auth.users`,
`storage.buckets`) and the `anon` / `authenticated` / `service_role` roles.
A self-hosted Postgres does not have them, so create the minimal shim before
running migrations. This is exactly what `bun run migrations:verify` does
internally; on a real server it must be done by hand once:

```bash
sudo -u postgres psql -d testify -c "create extension if not exists pgcrypto"
sudo -u postgres psql -d testify -c "create schema if not exists auth"
sudo -u postgres psql -d testify -c "create table if not exists auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb not null default '{}'::jsonb, created_at timestamptz not null default now())"
sudo -u postgres psql -d testify -c "create schema if not exists storage"
sudo -u postgres psql -d testify -c "create table if not exists storage.buckets (id text primary key, name text not null, public boolean not null default false, created_at timestamptz not null default now())"
sudo -u postgres psql -d testify -c "create role anon nologin" || true
sudo -u postgres psql -d testify -c "create role authenticated nologin" || true
sudo -u postgres psql -d testify -c "create role service_role nologin" || true
sudo -u postgres psql -d testify -c "grant usage on schema auth to testify"
sudo -u postgres psql -d testify -c "grant usage on schema storage to testify"
sudo -u postgres psql -d testify -c "grant all privileges on auth.users to testify"
sudo -u postgres psql -d testify -c "grant all privileges on storage.buckets to testify"
sudo -u postgres psql -d testify -c "alter schema auth owner to testify"
sudo -u postgres psql -d testify -c "alter schema storage owner to testify"
sudo -u postgres psql -d testify -c "alter table auth.users owner to testify"
sudo -u postgres psql -d testify -c "alter table storage.buckets owner to testify"
```

`0030_reconcile_profiles.sql` detaches `profiles.id` from `auth.users` and
`0031_better_auth_functions.sql` drops the trigger, so `auth.users` ends up
empty and unused. The shim is harmless and makes the migrations replayable.

## 5. Apply migrations

```bash
cd /home/abdul/Testify
bun install --frozen-lockfile
bun run migrations:apply        # or: bun run migrations:apply -- --dry-run first
bun run db:preflight            # now passes
```

Expected: `Applying 34 of 34 migration(s)…` on a fresh database, then
`All pending migrations applied.`

## 6. Web build environment

The deploy workflow runs `bun run build`, which runs `next build`. `next.config.ts`
reads `API_ORIGIN` at build time; the default `http://localhost:8000` is correct
when the proxy and API are on the same host. To be explicit, export it for the
service (or place it in `apps/web/.env.production`):

```bash
API_ORIGIN=http://127.0.0.1:8000
NEXT_PUBLIC_SITE_URL=https://go-quiz.duckdns.org
```

## 7. Reverse proxy and TLS

Keep the existing `https://go-quiz.duckdns.org` vhost that already serves the
Supabase build. It must:

- proxy `/` to `http://127.0.0.1:3000`
- proxy `/api/*` to `http://127.0.0.1:8000` (the Next rewrite also works), with
  a general body limit of `client_max_body_size 64m;` for uploads overall
- keep authentication and normal API limits separate from the APK upload:
  - `location /api/auth/` keeps `client_max_body_size 1m;` (original auth limit)
  - `location /api/` keeps the general upload limit, for example
    `client_max_body_size 64m;`
  - the Android CI publish path gets its own **exact-match** location, because
    GitHub Actions uploads the APK to `POST /api/app/version/publish`. Use an
    exact match (`location =`) so no other path can inherit the higher limit.
    In the `http { ... }` block add:

    ```nginx
    limit_req_zone $binary_remote_addr zone=apk_publish_req:1m rate=6r/m;
    limit_conn_zone $binary_remote_addr zone=apk_publish_conn:1m;
    ```

    Then add this location before the general `/api/` proxy:

    ```nginx
    location = /api/app/version/publish {
        client_max_body_size 200m;
        client_body_timeout 10m;
        proxy_request_buffering off;
        proxy_connect_timeout 10s;
        proxy_send_timeout 10m;
        proxy_read_timeout 10m;
        limit_req zone=apk_publish_req burst=2 nodelay;
        limit_conn apk_publish_conn 1;
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
    ```

    Authentication is the API's dedicated `Authorization: Bearer
    ANDROID_RELEASE_TOKEN`. Do not add the token to Nginx configuration, and do
    not log request headers. The publish endpoint accepts only an authenticated
    APK body; the API checks the token before applying its own 150 MB cap, and
    other API routes keep their normal limit. Only HTTPS is allowed for the
    publish URL.
- the frontend `/` location must keep its original body limit; it must never
  inherit the publish upload limit
- set `X-Forwarded-For` and `X-Forwarded-Proto`
- not cache `/api/*` or `/health`

Apply and verify the **effective** configuration on the server:

```bash
sudo nginx -t
sudo nginx -T
sudo systemctl reload nginx
```

In `sudo nginx -T`, locate the exact `server` and `location` blocks and check:
`location = /api/app/version/publish` (not a prefix match), its
`client_max_body_size`, `limit_req`, `limit_conn`, proxy timeouts, and the
`/api/auth/` + `/api/` + `/` limits. Then run controlled checks against a
staging/test host with a staging token and a small test artifact: valid
authenticated upload succeeds, unauthenticated and wrong-token requests are
rejected, an over-limit upload is rejected, normal API/auth bodies keep their
original limits, and an ordinary user cannot publish. Do not stress-test
production.

Verify basic health:

```bash
curl -fsS https://go-quiz.duckdns.org/health
curl -fsS -o /dev/null -w '%{http_code}\n' https://go-quiz.duckdns.org/api/auth/google?next=/
# expect 302 once Google is configured
```

## 8. GitHub repository configuration

Secrets (Settings → Secrets and variables → Actions → Secrets):

| Secret                  | Meaning                                                                                                                                                  |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VPS_HOST`              | server address (unused when `DEPLOY_HOSTS` is set)                                                                                                       |
| `VPS_USER`              | SSH user                                                                                                                                                 |
| `VPS_SSH_KEY`           | private key that can run `git`, `bun`, and restart the stack                                                                                             |
| `VPS_REPO_PATH`         | optional; defaults to `/home/abdul/Testify`                                                                                                              |
| `ANDROID_RELEASE_TOKEN` | 256-bit random token for `POST /api/app/version/publish`; generate with `openssl rand -base64 32`, set the same value in `apps/api/.env`, never print it |

Variable (optional): `DEPLOY_HOSTS` = JSON array for multiple servers.

The SSH user must be able to `sudo systemctl`/`pg_ctl` only if you run those in
the deploy — the workflow itself needs no sudo.

## 9. Google OAuth

Google Cloud Console → APIs & Services → Credentials → OAuth client (Web):

- Authorized JavaScript origin: `https://go-quiz.duckdns.org`
- Authorized redirect URI: `https://go-quiz.duckdns.org/api/auth/callback/google`

`/health` should report `"status":"ok"`.

## 10. Move the data from Supabase (one-time cutover)

Do this with the old stack still running and the old Supabase project intact.

1. **Snapshot** the Supabase project (dashboard → Database → Backups) and note
   the time. Keep it for the rollback window.
2. **Extract** from a machine that can reach Supabase (one-time cutover
   tooling removed after conversion; use `pg_dump`/storage copy manually).
3. **Rehearse** the restore into a scratch database and run the app smoke test
   there. `restore.sh` drops `public` and replays the Supabase schema, so it is
   for rehearsal only.
4. **Production import** is _data-only_ on top of the migrated schema:

   ```bash
   pg_dump "$SOURCE_DATABASE_URL" --data-only --no-owner --no-privileges \
     --schema=public --column-inserts --file cutover-data.sql
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f cutover-data.sql
   ```

   Run it in a maintenance window, immediately after a fresh snapshot.
5. **Copy storage** (`chapter-content` objects) into `STORAGE_ROOT` manually
   (one-time cutover tooling removed after conversion).
6. **Convert identities.** Old `auth.users` UUIDs are not Better Auth IDs. This
   step is not automated and must be designed and rehearsed on staging before
   `main` is merged:
   - user signs in with Google → Better Auth creates `public."user"` and
     `public.account`;
   - reconcile by email: move `attempts`/other references from the new profile
     id to the old profile id, delete the duplicate profile, then delete or
     re-key the new Better Auth user.
   - Do not let users sign in on the new stack before this is settled, or you
     will create duplicate profiles for every account.
7. Verify counts and hashes (`verify.sh` on staging; row counts on production).

## 11. Pre-merge checklist (do all of these before pushing to `main`)

- [ ] Server audit from section 0 shows every dependency present
- [ ] `sudo -u postgres psql -d testify -c '\dt public.*'` shows the migrated tables
- [ ] `bun run migrations:apply` says the database is up to date
- [ ] `bun run db:preflight` ends with `preflight: ok`
- [ ] `bun run typecheck` and `bun test` pass on the server checkout
- [ ] `bun run build` succeeds on the server
- [ ] `apps/api/.env` has all required keys, mode 600, no `SUPABASE_*` left
- [ ] `curl -fsS http://127.0.0.1:8000/health` shows `"status":"ok"`
- [ ] `https://go-quiz.duckdns.org/practice` loads from the server
- [ ] Google callback registered for `/api/auth/callback/google`
- [ ] Storage root exists, is writable, and has a backup policy
- [ ] Redis answers `PONG`
- [ ] Data import rehearsed on a scratch database with matching row counts
- [ ] Identity conversion rehearsed for at least one real account
- [ ] Supabase backup taken and the rollback window agreed
- [ ] GitHub secrets set (`VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`)
- [ ] Deploy workflow tested with `workflow_dispatch`? No — it deploys `main`.
      Test by merging a single small change, not by guessing.

## 12. After the first deploy

```bash
tail -f "$HOME/go-quiz-production.log"          # set by start:all in the workflow
curl -fsS http://127.0.0.1:8000/health | jq .
curl -fsS https://go-quiz.duckdns.org/practice >/dev/null && echo ok
psql "$DATABASE_URL" -Atc 'select count(*) from public.questions'
ls -la /var/lib/testify/storage
```

Then, in a browser (not available on this machine): sign in with Google as the
admin, upload a PDF, open a chapter, start and submit an attempt, and check the
dashboard.

## 13. Rollback

- **Code:** the workflow rolls back automatically when the new build is not
  healthy. Manually: `git checkout <previous-main-commit>` and rerun the deploy
  steps (`bun install`, `bun run build`, `bun run start:all`).
- **Database:** migrations are forward-only. A rollback of the _code_ is safe
  for additive migrations; a migration that changed data needs the Supabase
  snapshot. Keep the old Supabase project read-only until the window closes.
- **Full revert:** point the reverse proxy/DNS back at the Supabase build and
  restore `apps/api/.env` with the old `SUPABASE_*` keys. This only works while
  the old project still exists.

## 14. Troubleshooting

| Symptom                                        | Check                                                               |
| ---------------------------------------------- | ------------------------------------------------------------------- |
| Deploy stops at "DATABASE_URL is not set"      | key missing from `apps/api/.env` on the server                      |
| `preflight: could not connect`                 | `systemctl status postgresql`, role/password, `pg_hba.conf`         |
| `preflight: schema is incomplete`              | `bun run migrations:apply`                                          |
| `preflight: the pgcrypto extension is missing` | `create extension` as superuser                                     |
| API healthy but `/practice` 502                | web process crashed; `tail "$HOME/go-quiz-production.log"`          |
| Google login 400                               | callback URI mismatch (`/api/auth/callback/google`)                 |
| All clients rate-limited                       | Redis state: `redis-cli -p 6379 --scan --pattern 'physics:rl*'`     |
| Upload 413                                     | reverse-proxy body limit, not the app                               |
| Old users see an empty dashboard               | identity conversion not done; profiles/attempts still use old UUIDs |
