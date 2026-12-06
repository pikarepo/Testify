# 02 — Architecture, Style Contract, and Refactor Backlog

## Actual layer tree

```text
apps/api
  index.ts                     Hono server, startup, health
  composition-root.ts          the only wiring point
  core/                        BaseController, AppEnv
  errors/                      API error envelope
  middleware/                  auth, admin, class access, rate limit, blocklist
  lib/                         env, Supabase client, Redis, settings cache
  modules/<module>/
    <module>.module.ts         factory
    application/               use cases
    infrastructure/            PostgREST/SQL/storage adapters
    presentation/              routes + controller
  tests/                       unit + live integration
apps/web
  app/                         Next.js routes
  components/                  workspace + admin UI
  lib/                         client-side guest/offline logic
packages/domain
  modules/<aggregate>/         entities, aggregates, ports
  value-objects/
  errors/
packages/shared
  request-dtos/                Zod DTOs and shared types
packages/frontend
  adapters/                    auth, storage, theme
  lib/                         HTTP client
  modules/                     services + React Query hooks
```

The dependency direction is intended to be:

```text
presentation → application → domain ports
                    ↑
              infrastructure implements ports
                    ↑
              composition-root wires
```

## The 10 OOP rules for this migration

These are the rules the execution agent must preserve. They are derived from the code that is already correct, not invented abstractions.

1. **Domain has no I/O.** No `pg`, `ioredis`, `better-auth`, `@supabase`, HTTP, filesystem, or `process.env` in `packages/domain`.
2. **Application depends on ports, never adapters.** No concrete repository import, no default `new Repository()` inside a use case.
3. **Infrastructure implements domain/application ports.** SQL, storage, and auth SDKs stay in `apps/api/modules/*/infrastructure`.
4. **Presentation maps transport only.** Controllers parse/validate and call one application method; they do not build SQL or auth sessions.
5. **The composition root is the only wiring point.** `apps/api/composition-root.ts` constructs adapters and injects them.
6. **Constructor injection, explicit dependencies.** No module-level mutable service locator, except the existing documented actor/blocklist/guest resolvers.
7. **Aggregates enforce invariants.** Attempt, quiz, report, and midterm rules live in domain/application, not in a route or SQL string.
8. **Value objects are immutable.** IDs, scores, question kinds, and role checks do not mutate in place.
9. **Translate errors at the adapter boundary.** PostgREST/`pg` errors become `AppError`/`DatabaseAppError`; raw DB messages never reach clients.
10. **One reason to change per class.** Split god repositories/services before adding a second database driver.

## Forbidden patterns

| Forbidden | Why | Existing example |
|---|---|---|
| `@supabase`, `pg`, `ioredis`, `better-auth` in domain/application | Breaks the dependency rule and the integrity gate | `catalog.app.service.ts:26` |
| Application importing `../infrastructure/*` | Couples use cases to PostgREST/HTTP | `catalog.app.service.ts:28-40` |
| Application constructing repositories by default | Hidden wiring, untestable | `catalog.app.service.ts:102-104` |
| SQL/pg queries in controllers | Authorization and invariants leak into transport | none found |
| Returning raw DB errors | Leaks schema and internals | correctly handled by `failOnDbError` |
| `any` for DB rows | Masks schema drift | present in a few boundaries |
| New global singleton clients | Prevents test isolation and graceful shutdown | existing clients are lazy singletons; keep them in infrastructure |
| Editing applied migrations | Destroys checksum history | forbidden by `supabase/rules.md` |

## Verified violations

### 1. Application layer uses Supabase directly

`apps/api/modules/catalog/application/catalog.app.service.ts:26` imports `getSupabaseAdmin`; `:618-626` updates `profiles` directly for the one-time classroom compare-and-set.

This is the exact pattern the migration must remove. It should become a method on a profile/classroom port, e.g. `IProfileRepository.assignClassroomIfUnset(userId, semesterId, classId)`, implemented in infrastructure.

### 2. Application constructs concrete infrastructure

`catalog.app.service.ts:102-104` defaults to:

```ts
private readonly assignments = new AssignmentRepository(),
private readonly questionAssets = new QuestionAssetRepository(),
private readonly midterms = new MidtermRepository(),
```

The constructor also receives `CatalogRepository` directly (`:101`). This is not dependency inversion; it is construction inside the use case.

### 3. Application imports infrastructure types

- `apps/api/modules/settings/application/settings.app.service.ts:12` imports `SettingsRepository`.
- `apps/api/modules/auth/application/blocklist.app.service.ts:3` imports `BlocklistRepository`.
- `apps/api/modules/enrollment/application/enrollment.app.service.ts:12` imports from `../infrastructure/enrollment.repository`.
- `apps/api/modules/quiz/application/quiz.app.service.ts:30` imports `loadQuestionBank` from infrastructure.

Some are type-only and less severe. The migration still must not add a new DB driver behind these concrete imports.

### 4. God files

Measured with `wc -l` at audit time:

| Lines | File |
|---:|---|
| 3,525 | `apps/web/components/admin/admin-catalog-view.tsx` |
| 1,407 | `apps/api/modules/catalog/infrastructure/catalog.repository.ts` |
| 1,125 | `apps/web/components/workspace/test.tsx` |
| 1,125 | `apps/api/modules/catalog/application/catalog.app.service.ts` |
| 805 | `apps/web/components/workspace/practice.tsx` |
| 758 | `apps/api/modules/attempt/infrastructure/attempt.repository.ts` |
| 745 | `apps/api/modules/quiz/application/quiz.app.service.ts` |
| 715 | `apps/web/components/admin/admin-content-manager.tsx` |
| 669 | `apps/api/modules/analytics/application/analytics.app.service.ts` |
| 608 | `apps/web/components/admin/admin-attempts.tsx` |
| 545 | `packages/shared/request-dtos/catalog.ts` |
| 533 | `apps/api/modules/attempt/application/attempt.app.service.ts` |
| 522 | `apps/api/modules/catalog/presentation/catalog.controller.ts` |

`catalog.repository.ts` is the highest-risk migration file: it contains 51 PostgREST call sites and the bulk import RPC.

## Refactor backlog (must precede or accompany migration)

Order matters. Do not port the 1,407-line repository in one step.

1. **Add ports for the current concrete dependencies.**
   - `ICatalogRepository`, `IAssignmentRepository`, `IQuestionAssetRepository`, `IMidtermRepository`, `IProfileRepository`, `ISettingsRepository`.
   - Keep the existing domain interfaces where they already exist.
2. **Remove the direct Supabase call from `catalog.app.service.ts`.**
   - Move `setClassroom`’s compare-and-set into `CatalogRepository.setClassroomIfUnset` (or a profile port).
   - Delete the application import of `../../../lib/supabase`.
3. **Remove default construction in application services.**
   - Make all repositories required constructor arguments.
   - Wire them in `catalog.module.ts` / `composition-root.ts`.
4. **Split `catalog.repository.ts` by aggregate.**
   - `semester-class.repository.ts` (semesters, classes, class_subjects)
   - `subject-chapter-topic.repository.ts`
   - `question.repository.ts` (including the 5 RPCs)
   - `chapter-content.repository.ts`
   - Keep one facade only if callers need it.
5. **Split `catalog.app.service.ts`.**
   - `CatalogQueryService` (semesters/classes/subjects/chapters/topics/questions)
   - `MidtermService`
   - `AssignmentService`
   - `ContentService`
   - `CatalogImportService`
6. **Introduce `IContentStorage`.** `ContentStorage` is already a clean adapter; add the interface before swapping Supabase Storage.
7. **Introduce `IAuthProvider` and `ISessionRepository`.** `IAuthProvider` exists; add a session/profile port for Better Auth.
8. **Split admin UI only after the backend migration.** It is large but not on the data path.
9. **Add a real-Postgres integration harness.** PGlite is useful for SQL syntax, not for auth roles, `SECURITY DEFINER`, or `pg` driver behavior.

## Architectural integrity gate

The execution prompt must include this exact check twice (section 5 and Phase 9):

```bash
grep -rn "drizzle-orm|ioredis|pg|better-auth|@supabase" src/domain src/application
```

The repo has no `src/domain` or `src/application`; adapt the paths to the real tree:

```bash
grep -rnE "drizzle-orm|ioredis|better-auth|@supabase|from ['\"]pg['\"]" \
  packages/domain \
  apps/api/modules/*/application
```

Must return empty. Today it returns the two `catalog.app.service.ts` hits and will keep returning them until the refactor is done.

## Current strengths to preserve

- The browser is already decoupled from Supabase.
- `IAuthProvider` and `IProfileRepository` already exist in the domain.
- `ContentStorage` is a single storage adapter, not scattered upload code.
- Redis is isolated in `lib/redis.ts` and one rate-limit middleware.
- `failOnDbError` already translates PostgREST errors at the boundary.
- The migration runner has checksums, an advisory lock, and one transaction per file.
- No Realtime and no Edge Functions reduce the migration surface.
