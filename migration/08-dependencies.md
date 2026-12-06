# 08 — Dependencies

## Workspace packages

| Workspace | Package | Runtime deps | Dev deps |
|---|---|---|---|
| root | `go-quiz` | none | `@biomejs/biome ^2.5.13`, `@electric-sql/pglite ^0.6.1`, `@types/bun latest`, `typescript ^5.9.0` |
| `apps/api` | `go-quiz-api` | `app-domain`, `app-shared`, `@supabase/supabase-js ^2.114.0`, `hono ^4.12.26`, `ioredis ^5.9.2`, `zod ^4.4.3` | `@types/bun latest`, `typescript ^5.9.0` |
| `apps/web` | `go-quiz-web` | `@tanstack/react-query ^5.102.8`, `app-domain`, `app-frontend`, `app-shared`, `class-variance-authority`, `clsx`, `lucide-react`, `motion`, `next 16.4.6`, `react 19.3.0`, `react-dom 19.3.0`, `tailwind-merge` | Tailwind, ESLint, TypeScript |
| `packages/frontend` | `app-frontend` | `app-domain`, `app-shared`, `@tanstack/react-query` | React, TypeScript |
| `packages/domain` | `app-domain` | `app-shared` | TypeScript |
| `packages/shared` | `app-shared` | `zod ^4.4.3` | — |

Lockfile resolves `@supabase/supabase-js` to `2.119.2`, with transitive `@supabase/auth-js`, `postgrest-js`, `realtime-js`, `storage-js`, `functions-js`.

## Current database access

- No ORM, query builder, or `pg` dependency.
- All queries go through Supabase PostgREST (`@supabase/supabase-js`) or five Postgres RPCs.
- No Drizzle, Prisma, Kysely, or raw `pg` pool.
- Migrations use Bun’s built-in `SQL` client (`scripts/apply-migrations.ts:35`), not a package.
- Migration verification uses PGlite (`@electric-sql/pglite`) with a Supabase role/auth shim (`scripts/verify-migrations.ts:38-72`).

## Target additions (not installed)

Exact versions must be pinned at execution time after checking the registry. Do not install during the audit.

| Package | Layer | Purpose | Notes |
|---|---|---|---|
| `pg` | `apps/api` infrastructure | PostgreSQL pool | Prefer `pg` over `postgres` because the codebase already uses standard SQL and explicit transactions |
| `@types/pg` | `apps/api` dev | Types | Required for strict TS |
| `better-auth` | `apps/api` infrastructure | Google OAuth + sessions | Server-side only; never import in domain/application |
| `@google-cloud/...` or no extra package | auth adapter | Google OAuth | Better Auth can use its built-in Google provider; only client id/secret env are needed |
| S3 SDK (optional) | `apps/api` infrastructure | Object storage | Only if decision 6 chooses S3-compatible storage |
| `@playwright/test` (optional) | root dev | Browser verification | Only if the execution phase adds Playwright; not currently installed |

## Accepted transitive dependency — Better Auth and Kysely

`better-auth@1.7.29` declares `kysely` plus its Drizzle/Prisma/Kysely/Mongo adapter packages as direct dependencies. This is internal to Better Auth, not an app-level ORM choice.

- The application data layer remains `pg` + hand-written SQL.
- Do not add a direct `drizzle`, `prisma`, or `kysely` dependency to any workspace.
- Do not import Better Auth's adapters or Kysely from `packages/domain` or `apps/api/modules/*/application`.
- `bun pm ls --all` will list Kysely and the adapters after Better Auth is installed; this is expected and is not a gate failure.

## Target removals (after cutover)

| Package | When | Why |
|---|---|---|
| `@supabase/supabase-js` | After all repositories/auth/storage are ported and verified | Removes PostgREST, GoTrue, Storage, Realtime clients |
| Supabase CLI / dashboard steps | Not a package; update docs | No Supabase project in the target |
| `@electric-sql/pglite` | Keep for fast SQL tests, but add a real Postgres gate | PGlite cannot prove role/auth/`SECURITY DEFINER` behavior |

Do **not** remove `ioredis`; Redis remains the rate limiter.

## Version policy

- Keep `hono`, `zod`, React, Next, and TanStack at their current major versions during the migration. A framework upgrade mixed with a database/auth migration is unreviewable.
- Pin new packages exactly in `package.json` (no `^`) for the migration branch, then relax after the cutover if the team prefers.
- Commit `bun.lock` with the dependency change.
- Do not add an ORM and a new auth library in the same phase without separate gates.

## Dependency-direction rules

```text
packages/domain        → app-shared only
packages/shared        → zod only
packages/frontend      → app-domain, app-shared, TanStack
apps/api/application   → app-domain, app-shared, ports
apps/api/infrastructure→ app-domain, app-shared, pg/better-auth/storage SDK
apps/api/presentation  → application, shared DTOs
apps/web               → app-frontend, app-domain, app-shared
```

`pg`, `better-auth`, `ioredis`, and any storage SDK must never appear in `packages/domain` or `apps/api/modules/*/application`.

## Verification

```bash
node -e 'const p=require("./apps/api/package.json"); const bad=["drizzle-orm","drizzle-kit","prisma","@prisma/client","kysely"].filter((n)=>p.dependencies?.[n]||p.devDependencies?.[n]); if(bad.length){console.error(bad);process.exit(1)}'
grep -rnE "drizzle-orm|prisma|kysely" packages/domain apps/api/modules/*/application
bun pm ls --all | grep -E "@supabase|better-auth|ioredis| pg@"
```

At audit time this returned Supabase and ioredis, and no `pg` or Better Auth. After Phase 1 it returns `pg`, Better Auth, and ioredis. Better Auth's transitive Kysely adapters may also appear; the direct-dependency and source-import checks above are the authoritative gates.
