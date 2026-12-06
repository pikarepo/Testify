# 04 — Authentication Flow and Migration Constraints

## Current flow (Google only)

```text
Browser
  beginGoogleSignIn(next)
    → window.location = `${API}/api/auth/google?next=/`
API
  GET /api/auth/google
    → 302 to `${SUPABASE_URL}/auth/v1/authorize?provider=google&redirect_to=${APP_URL}${next}&apikey=${SUPABASE_ANON_KEY}`
Supabase / Google
    → redirect to `${APP_URL}/` or `${APP_URL}/admin` with implicit-flow tokens in the URL fragment
Browser
  completeGoogleSignIn()
    → read #access_token/#refresh_token/#expires_in from the fragment
    → scrub the fragment/query from history
    → GET /api/auth/me with Authorization: Bearer <access_token>
API
  authMiddleware → supabase.auth.getUser(token)
    → resolveActor(userId,email)
      → profiles.findById(userId)
      → create profile if missing (bootstrap admin promotion)
    → role / blocklist / email-domain checks
    → returns profile
Browser
  stores { accessToken, refreshToken, expiresAt, profile }
  under localStorage key `physics-test-session`
```

There is no password auth, no magic link in production, no cookie session, and no server-side session store.

## File-by-file

| File | Responsibility |
|---|---|
| `apps/api/modules/auth/presentation/auth.routes.ts:10-21` | `/google`, `/refresh`, `/logout`, `/me`, admin user routes |
| `apps/api/modules/auth/presentation/auth.controller.ts:23-46` | Builds the Supabase authorize URL |
| `apps/api/modules/auth/application/auth.app.service.ts` | Refresh, sign-out, profile CRUD, role guards |
| `apps/api/modules/auth/infrastructure/supabase-auth.adapter.ts:30,38,46` | Refresh, verify, revoke |
| `apps/api/middleware/auth.ts:31-83` | Bearer verification, actor resolution, role/block/domain checks |
| `apps/api/middleware/refresh-blocklist.ts:41-63` | Rotates refresh token, rejects blocked users |
| `apps/api/modules/auth/infrastructure/profile.repository.ts` | Profile persistence; deletes Auth user at `:170` |
| `apps/api/composition-root.ts` | Actor resolver, bootstrap admin promotion, blocklist wiring |
| `packages/frontend/modules/auth/auth.service.ts:16-24,118-158` | Google URL, callback parsing, session persistence |
| `packages/frontend/adapters/auth/auth-adapter.web.ts:10,25-103` | `localStorage` adapter, key `physics-test-session` |
| `apps/api/tests/helpers/integration.ts:101-176` | Live Supabase admin user/link helpers |

## Token lifecycle

- Access token: Supabase JWT, sent as `Authorization: Bearer`.
- Refresh token: opaque, sent to `POST /api/auth/refresh`.
- Expiry: client stores `expiresAt`; the HTTP client retries one 401 after refresh.
- Logout: `POST /api/auth/logout` calls `auth.admin.signOut(accessToken)`.
- Delete user: delete `profiles` row first, then `auth.admin.deleteUser(id)`; on failure, restore the profile snapshot (`profile.repository.ts:160-197`).
- Blocked user: checked on every authenticated request and on refresh. The refresh middleware rotates the token first because Supabase refresh tokens are opaque.
- Bootstrap admin: `ADMIN_BOOTSTRAP_EMAILS` promotes on actor resolution and prevents demotion/deletion (`auth.app.service.ts:44-77`).

## Profile creation

- `handle_new_user()` on `auth.users` inserts `(id, email, full_name)`.
- `resolveActor` also creates a profile if the trigger did not (`composition-root.ts`).
- **Live bug:** live `profiles.role` defaults to `'user'`, and `handle_new_user` does not set a role. New signups receive `'user'`, which `authMiddleware` rejects. Existing rows are `admin`/`student` because they were created through a path that set the role.
- The self-hosted auth hook must set `role = 'student'` explicitly.

## Migration constraints

### Identity preservation

`profiles.id` is the root of 10 user-ID columns and many cascades. The lowest-risk Better Auth migration is:

1. Create the Better Auth user table.
2. Insert each existing `profiles` row as a Better Auth user with the **same UUID string** as its ID.
3. Keep `profiles.id` unchanged.
4. Point the profile FK at the new user table (or drop the FK and enforce in app code).
5. Invalidate all Supabase sessions; users sign in with Google again.

Better Auth normally generates its own IDs. The execution agent must either configure UUID-compatible IDs or insert users with explicit IDs, then verify that `profiles.id` still matches. A mapping table is the fallback, but it requires updating every FK and is higher risk.

### Google OAuth

- Google Cloud Console authorized redirect URI must change from
  `https://<project-ref>.supabase.co/auth/v1/callback`
  to the Better Auth callback on the API host, e.g. `https://<api-host>/api/auth/callback/google`.
- This is a **human/console task**, not something the execution agent can do.
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` become server env vars.
- Better Auth needs `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL`.
- The current `next` allowlist (`/`, `/admin`) must be preserved to prevent open redirects.

### Session model decision

The current API looks up the profile from the database on every request after verifying the token. That keeps role, class, and blocklist changes immediate. The migration should preserve this: token identifies the user; authorization state comes from `profiles` and `blocked_users`, not from long-lived role claims.

### Refresh and revocation

- Better Auth sessions must support revocation on logout and user deletion.
- The blocklist refresh guard must be reimplemented against the Better Auth session refresh endpoint; it currently depends on Supabase rotating an opaque refresh token.
- If the new session model uses httpOnly cookies, update the frontend adapter and CSRF policy; do not silently keep localStorage bearer tokens if cookies are chosen.

### Tests

`apps/api/tests/helpers/integration.ts` creates users with Supabase admin endpoints (`/auth/v1/admin/generate_link`, `/auth/v1/verify`, `/auth/v1/admin/users`). These helpers must be replaced with Better Auth test helpers or a direct test user factory. Until then, live integration tests cannot run after Supabase removal.

### Security findings to fix during auth migration

1. Live `profiles.role` default `'user'` is outside the domain type and breaks new signups.
2. Live permissive insert policy `Users can insert own profile` allows a client to choose its own `role` if a profile row is absent.
3. `email` is nullable live but treated as non-null by repositories.
4. `created_at` is `timestamp without time zone` live; the domain returns an ISO string, but timezone assumptions should be made explicit.
5. The OAuth flow has no `state` parameter; the frontend documents this login-CSRF limitation (`packages/frontend/modules/auth/auth.service.ts:62-77`). Better Auth should add state/PKCE.
