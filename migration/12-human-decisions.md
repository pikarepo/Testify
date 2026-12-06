# 12 — Human Decisions

These are the only decisions that block execution. Each has options, a recommendation, and the consequence of choosing differently. Reply with shorthand such as `1A, 2A, 3A, 4=256mb, 5 DB, 6A, 7A`.

## Decision 1 — How to reconcile the live schema drift

The live `profiles` table does not match the migrations, and the ledger cannot see it.

- **A. Baseline the live schema, then add corrective migrations.** Create a reviewed baseline of the actual 20 tables, then a forward migration that fixes `profiles` (`role` default/constraint, `email not null`, `timestamptz`) and removes the starter policies.
- **B. Rebuild from repo migrations on a fresh database and copy data.** Cleaner migration history, but the copy must transform `profiles` and risks losing live-only columns.
- **C. Proceed with the live schema as-is.** Fastest, but ships a broken role default and an unknown authorization model.

**Recommendation: A.** It preserves the live data and makes the drift explicit and reviewable before auth changes.

## Decision 2 — Auth identity strategy

- **A. Better Auth with preserved UUIDs.** Insert existing `profiles.id` values as Better Auth user IDs; keep every FK unchanged.
- **B. Better Auth with new IDs plus a mapping table.** Cleaner provider IDs, but every user-ID column and FK must be migrated.
- **C. Keep Supabase Auth.** Avoids auth work but defeats the self-hosted goal.

**Recommendation: A.** It is the only option that avoids touching 10 user-ID columns and their cascades.

## Decision 3 — Database access layer

- **A. `pg` Pool plus hand-written SQL in infrastructure repositories.** No ORM; preserves the existing repository boundaries and explicit transactions.
- **B. Drizzle ORM.** Typed schema and migrations, but adds a new abstraction and a second migration system.
- **C. Kysely query builder.** Typed SQL with less magic, but still a new dependency and learning curve.

**Recommendation: A.** The code already uses explicit SQL/RPC semantics; an ORM would obscure `submit_attempt` and the bulk importer.

## Decision 4 — Redis memory policy

- **A. 256 MB, `noeviction`.** Rate-limit counters are never evicted; writes fail under pressure and the middleware applies its documented fallback.
- **B. 256 MB, `allkeys-lru`.** Keeps writes working but can evict active counters and weaken limits.
- **C. No limit.** Risks host OOM.

**Recommendation: A.** TTLs bound memory, and correctness of the limiter matters more than surviving a full cache.

## Decision 5 — Authorization source

- **A. Database lookup on every request.** Token identifies the user; `profiles.role`, `class_id`, and `blocked_users` decide access.
- **B. Role/class claims inside the session token.** Fewer queries, but role changes and blocks are stale until refresh.
- **C. Hybrid: role in token, class/block in DB.** More complex and easy to get inconsistent.

**Recommendation: A.** The current API already does this, and it makes admin demotion/blocking immediate.

## Decision 6 — Storage backend

- **A. Local filesystem on the API host behind `ContentStorage`.** Simplest for one VPS; backup is the operator’s responsibility.
- **B. S3-compatible object storage.** Durable and scalable; adds credentials, endpoint, and egress.
- **C. Keep Supabase Storage temporarily.** Not self-hosted; only a transition.

**Recommendation: A.** The deployment is single-VPS and class-scale; the adapter boundary makes a later S3 move cheap.

## Decision 7 — Cutover mode

- **A. Maintenance window.** Stop writes, dump/restore, switch env/DNS, verify, reopen.
- **B. Dual-write/parallel run.** Lower downtime, much higher complexity and consistency risk.
- **C. Big-bang with no window.** Not acceptable for graded attempts and auth.

**Recommendation: A.** With 4 users and 4 attempts, a short window is safer than a dual-write system.

## Decision 8 — Third-party package policy (locked 2026-12-07)

Do **not** add a package unless there is a real capability gap. Prefer, in order:

1. **Bun built-in APIs** (`Bun.file`, `Bun.write`, `Bun.CryptoHasher`, `node:fs/promises`, `node:crypto`).
2. **A dependency already declared and locked** (for example Hono's `parseBody`, `hono/jwt`, or `jose`, which Better Auth already brings).
3. **A new package**, only after the verification below.

Before any new package is added, verify it from authoritative sources and record the evidence in `15-execution-report.md`:

- npm registry metadata for the **exact** version: `https://registry.npmjs.org/<name>/<version>` — name, repository URL, license, maintainer, `dist.integrity`, and `dist.attestations`/provenance when published.
- the official upstream repository (correct org, not a fork): license, recent commits/releases, not archived.
- weekly downloads as a supply-chain signal: `https://api.npmjs.org/downloads/point/last-week/<name>`.
- a vulnerability scan (`bun audit` and/or OSV) and no deprecation notice.
- an exact version pin; **never** use `alpha`, `beta`, `rc`, or `latest` for production.
- reject typo-squatted or malformed names, packages with no upstream source, and packages whose repo does not match the registry metadata.

Storage decision under this policy:

- Use Bun's built-in file APIs behind `ContentStorage`; do not add `unstorage`. The stable `1.17.6` release pulls eight transitive packages (including `chokidar`, `h3`, `ofetch`), and `2.0.0-beta.0` is a beta, so neither is appropriate for production.
- Keep Hono `parseBody()` for multipart uploads (already in use), and use `node:crypto`/`Bun.CryptoHasher` for SHA-256 manifests.
- Sign one-hour download URLs with `jose` (already in the tree via Better Auth, provenance-attested) or `hono/jwt`. Do not hand-roll crypto or token parsing.

Existing custom code that stays: the Redis sliding-window Lua limiter. Decision 6/Phase 6 says move it, not replace it.

## Auto-resolved (do not ask)

These are fixed by the audit or the user’s constraints:

| Item | Resolution |
|---|---|
| Realtime | None exists; dropped. No replacement transport. |
| Docker | Not used. Do not introduce it. |
| MongoDB | Not used. Postgres only. |
| Role model | Keep `student` / `admin`. No new roles. |
| API response envelope | Keep `{success,data}` / `{success,error}`. |
| Student/guest behavior | Keep the current class-code and offline-guest model. |
| Migration framework | Keep the SQL runner, ledger, checksums, advisory lock. Do not replace it. |
| Applied migrations | Immutable. Add forward migrations only. |
| `git push` | Forbidden unless the user explicitly asks. |
| `.env` | Do not read, print, or modify production `.env`. Use `.env.local` / process env. |
| Edge Functions / cron / queues | None. Do not add. |
| Supabase project deletion | Not part of execution; human decision after rollback window. |
| New packages | Only for a real gap; verify registry, upstream repo, downloads, and vulnerabilities first; pin exact; no alpha/beta/rc. |
| Local storage | Bun built-ins behind `ContentStorage`; do not add `unstorage` or an ORM. |
| Signed download URLs | Reuse `jose`/`hono/jwt`; no custom crypto. |

## Human-only tasks (cannot be done by the execution agent)

| Task | Blocking? |
|---|---|
| Create Google OAuth web client and register the new callback URL | **BLOCKING** for production sign-in |
| Supply `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | **BLOCKING** |
| Supply `BETTER_AUTH_SECRET` | **BLOCKING** |
| Provide the Postgres/Redis hosts and credentials | **BLOCKING** |
| Approve the production cutover window | **BLOCKING** |
| Decide whether to keep the old Supabase project as rollback | **NON-BLOCKING** for staging, blocking for deletion |
| Rotate any credentials exposed in old envs | **NON-BLOCKING** until cutover |
