# Data migration toolchain

Extract a **dev/test** Postgres database and its private `chapter-content`
objects, restore them into a scratch database, and prove the restore with row
counts and SHA-256 checksums.

No `out/` artifact, SQL dump, or checksum file is committed.

## Safety guards

- `SOURCE_DATABASE_URL` must be set explicitly; there is no production default.
- If `auth.users` has more than `MAX_SOURCE_USERS` rows (default 100) and
  `ALLOW_LARGE_SOURCE` is not `1`, extraction aborts. This catches an accidental
  production connection.
- `restore.sh` refuses a target database whose name lacks `restore`, `test`, or
  `scratch` unless `FORCE_RESTORE=1`.
- Secrets are read from the environment, never written to the manifest.

## Steps

```bash
# A — extract from the dev source
SOURCE_DATABASE_URL=postgresql://... \
SUPABASE_URL=https://dev-project.supabase.co \
SUPABASE_SERVICE_ROLE_KEY=... \
bash scripts/data-migration/extract.sh

# B — restore into a scratch database
createdb testify_restore_test
DATABASE_URL=postgresql://localhost:5432/testify_restore_test \
  bash scripts/data-migration/restore.sh

# C — verify counts and checksums
DATABASE_URL=postgresql://localhost:5432/testify_restore_test \
  bash scripts/data-migration/verify.sh
```

When Postgres lives outside `PATH` (the repo-local install), set
`PG_BIN=/path/to/postgres/bin`. If the source is newer than the restore target
(for example a PG17 dev Supabase into local PG16), set `PSQL_BIN` and
`PG_DUMP_BIN` separately: `pg_dump` must match the source, while `psql` may be
the target version. `restore.sh` strips newer `SET` lines the target rejects.

## Output

```text
out/schema.sql            public schema (auth/storage excluded)
out/data.sql              public data, column inserts
out/auth-users.sql        only when the source has auth.users
out/storage/              copied bucket objects (when credentials are set)
out/MANIFEST.json         per-table row counts + storage checksums
out/MANIFEST.sha256       sha256sum -c compatible storage manifest
```

## Validation status

Validated end-to-end against the repo-local self-hosted Postgres
(`testify_dev` → `testify_restore_test`): extraction, restore, row-count parity,
and the application smoke suite. Supabase Storage copy is implemented but
**not executed** here because this session has no dev Supabase credentials.
Supabase `auth.users` → Better Auth `public."user"` identity conversion remains
part of the cutover plan and is not automated by these scripts.
