/**
 * Applies pending SQL migrations to the database this server points at.
 *
 *   bun run migrations:apply             apply everything not yet applied
 *   bun run migrations:apply -- --dry-run  show what would run, write nothing
 *
 * Each server runs this with its own credentials, so every environment keeps
 * its own database and its own progress:
 *
 *   DATABASE_URL=postgresql://testify:<password>@127.0.0.1:5432/testify
 *
 * Post-migration the target is the local Postgres. `SUPABASE_DB_URL` is still
 * accepted as a legacy fallback so the old Supabase server can apply migrations
 * during the overlap; set exactly one target.
 *
 * Put it in `apps/api/.env` (the deploy workflow loads that file) or export it
 * for a one-off run. This is a Postgres connection string, NOT the
 * service-role/secret API key: that key only reaches PostgREST and cannot run
 * DDL.
 *
 * Applied files are recorded in `public.schema_migrations`, so a deploy only
 * runs what is new — the whole set is also replay-safe (see
 * `bun run migrations:verify`), but skipping applied files keeps deploys fast
 * and makes an accidental edit to an already-applied migration visible.
 *
 * Multi-server safety: several VMs may run this runner — against one shared
 * database, or against each VM's own database from the same checkout. The
 * guarantees below exist so a crashed or hung migration can never take a
 * production server down or leave half-applied state behind:
 *
 *  - Refuse-fast pre-check: drifted files (edited after being applied) and
 *    unknown ledger rows (applied by a newer checkout than this one) abort
 *    the run before any DDL, while the old build is still serving.
 *  - One runner at a time per database: the advisory lock is taken with
 *    `pg_try_advisory_lock` in a bounded wait (MIGRATIONS_LOCK_WAIT_MS,
 *    default 180s) instead of blocking forever. The Supabase stub bootstrap
 *    and ledger creation happen INSIDE the lock, so concurrent runners
 *    cannot race them.
 *  - One transaction per file: a failing migration rolls back completely,
 *    is not recorded in the ledger, and stops the batch — the database is
 *    left at the previous migration, never half-applied. The error names
 *    the file that failed.
 *  - Bounded waits inside each migration: lock_timeout
 *    (MIGRATIONS_LOCK_TIMEOUT_MS, default 30s) and statement_timeout
 *    (MIGRATIONS_STATEMENT_TIMEOUT_MS, default 600s; 0 disables) are set
 *    per transaction, so a migration blocked behind a long-running query
 *    fails fast instead of hanging a deploy.
 *
 * The runner never stops the application. In deploy.yml the old build keeps
 * serving while migrations run and is only stopped after they succeed, so
 * every migration must remain backward compatible with the previous build:
 * on failure the database stays ahead of the code, and a code rollback does
 * not roll the schema back. Take a backup (e.g. pg_dump) before deploys on
 * production hosts; this runner provides atomicity, not backups.
 */

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SQL } from 'bun';

const MIGRATIONS_DIR = join(import.meta.dir, '..', 'supabase', 'migrations');
const LEDGER = 'public.schema_migrations';
// Arbitrary but stable: every server must use the same key to serialise.
const LOCK_KEY = 8_427_311;

/** Non-negative integer env override, falling back to the default. */
function intFromEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
}

// How long to wait for another runner to finish before refusing to run.
const LOCK_WAIT_MS = intFromEnv('MIGRATIONS_LOCK_WAIT_MS', 180_000);
// Per-migration lock_timeout: fail fast instead of queueing behind a table lock.
const LOCK_TIMEOUT_MS = intFromEnv('MIGRATIONS_LOCK_TIMEOUT_MS', 30_000);
// Per-migration statement_timeout (0 = no timeout) so a runaway statement
// cannot hang a deploy until the workflow's command_timeout kills it mid-file.
const STATEMENT_TIMEOUT_MS = intFromEnv('MIGRATIONS_STATEMENT_TIMEOUT_MS', 600_000);

const dryRun = process.argv.includes('--dry-run');
const primaryUrl = process.env.DATABASE_URL;
const fallbackUrl = process.env.SUPABASE_DB_URL;

// Two different targets are ambiguous: the runner must never guess which
// database a deploy is about to change.
if (primaryUrl && fallbackUrl && primaryUrl !== fallbackUrl) {
  console.error(
    'Refusing to run: DATABASE_URL and SUPABASE_DB_URL point at different databases. ' +
      'Set exactly one target.',
  );
  process.exit(1);
}

const url = primaryUrl ?? fallbackUrl;

if (!url) {
  console.error(
    [
      'DATABASE_URL is not set, so no migration can be applied.',
      '',
      'Add the Postgres connection string to apps/api/.env on this server:',
      '  DATABASE_URL=postgresql://testify:<password>@127.0.0.1:5432/testify',
      '',
      'The service-role/secret API key cannot run DDL.',
    ].join('\n'),
  );
  process.exit(1);
}

/** Host/database identity without credentials, printed before any DDL. */
function describeTarget(value: string): string {
  try {
    const parsed = new URL(value);
    return `${parsed.hostname}:${parsed.port || '5432'}${parsed.pathname} as ${parsed.username}`;
  } catch {
    return 'unparseable connection string';
  }
}

if (!dryRun) {
  console.log(`Migration target: ${describeTarget(url)}`);
}

const files = readdirSync(MIGRATIONS_DIR)
  .filter((file) => file.endsWith('.sql'))
  .sort();

if (files.length === 0) {
  console.error(`No .sql migrations found in ${MIGRATIONS_DIR}`);
  process.exit(1);
}

type Row = { filename: string; checksum: string };

const checksumOf = (text: string): string => createHash('sha256').update(text).digest('hex');

const sql = new SQL(url, { max: 1 });

async function readLedger(): Promise<Map<string, string>> {
  const present = await sql.unsafe<{ present: boolean }[]>(
    'select to_regclass($1) is not null as present',
    [LEDGER],
  );
  if (!present[0]?.present) return new Map();
  const rows = await sql.unsafe<Row[]>(`select filename, checksum from ${LEDGER}`);
  return new Map(rows.map((row) => [row.filename, row.checksum]));
}

/**
 * Pending files, already-applied files whose content changed (drift), and
 * ledger rows with no file in this checkout (unknown — the database is ahead
 * of the code). Drift and unknown must both refuse the run: applying on top
 * of either can corrupt the schema history every VM shares.
 */
async function plan(): Promise<{
  pending: Array<{ file: string; text: string; checksum: string }>;
  drifted: string[];
  unknown: string[];
}> {
  const applied = await readLedger();
  const known = new Set(files);
  const unknown = [...applied.keys()].filter((file) => !known.has(file)).sort();
  const pending: Array<{ file: string; text: string; checksum: string }> = [];
  const drifted: string[] = [];

  for (const file of files) {
    const text = readFileSync(join(MIGRATIONS_DIR, file), 'utf8');
    const checksum = checksumOf(text);
    const previous = applied.get(file);
    if (previous === undefined) pending.push({ file, text, checksum });
    else if (previous !== checksum) drifted.push(file);
  }

  return { pending, drifted, unknown };
}

/** Human-readable refusal for drifted / unknown ledger state. */
function refusalLines(drifted: string[], unknown: string[]): string[] {
  const lines: string[] = [];
  if (drifted.length > 0) {
    lines.push(
      'These migrations were applied here before but their file changed:',
      ...drifted.map((file) => `  - ${file}`),
      '',
      'An applied migration must not be edited. Add a new migration instead.',
      'If the edit is intentional and safe to skip, record it manually:',
      `  update ${LEDGER} set checksum = '<sha256>' where filename = '<file>';`,
      '',
    );
  }
  if (unknown.length > 0) {
    lines.push(
      'The ledger records migrations that are not in this checkout:',
      ...unknown.map((file) => `  - ${file}`),
      '',
      'This checkout is behind the database. Roll the code forward (deploy a',
      'newer commit) instead of hand-editing the ledger.',
      '',
    );
  }
  return lines;
}

try {
  if (dryRun) {
    const { pending, drifted, unknown } = await plan();
    console.log(`Dry run: ${pending.length} of ${files.length} migration(s) pending.`);
    for (const item of pending) console.log(`  would apply ${item.file}`);
    if (drifted.length > 0 || unknown.length > 0) {
      console.error(refusalLines(drifted, unknown).join('\n'));
      process.exitCode = 1;
    }
  } else {
    // Refuse-fast pre-check (read-only): drift or a database ahead of this
    // checkout aborts before any DDL, while the old build is still serving.
    const precheck = await plan();
    if (precheck.drifted.length > 0 || precheck.unknown.length > 0) {
      console.error(
        [
          'Refusing to migrate; nothing was changed.',
          '',
          ...refusalLines(precheck.drifted, precheck.unknown),
        ].join('\n'),
      );
      process.exit(1);
    }

    // Bounded advisory-lock acquisition. A plain pg_advisory_lock would wait
    // forever behind a crashed runner's still-open session; try-lock with a
    // deadline fails the deploy loudly instead of hanging it. The pool is
    // max:1, so every statement below rides the same locked session.
    let locked = false;
    const deadline = Date.now() + LOCK_WAIT_MS;
    for (;;) {
      const rows = await sql.unsafe<{ locked: boolean }[]>(
        'select pg_try_advisory_lock($1) as locked',
        [LOCK_KEY],
      );
      if (rows[0]?.locked === true) {
        locked = true;
        break;
      }
      if (Date.now() >= deadline) {
        throw new Error(
          `Timed out after ${LOCK_WAIT_MS}ms waiting for the migration lock. ` +
            'Another deploy is probably running against this database; wait for it ' +
            'to finish, or raise MIGRATIONS_LOCK_WAIT_MS. Nothing was changed.',
        );
      }
      await Bun.sleep(500);
    }

    try {
      // A fresh self-hosted Postgres has none of Supabase's managed schemas or
      // browser roles, but the early migrations reference them: 0001/0017 need
      // auth.users, 0004 inserts into storage.buckets, and several migrations
      // grant to service_role/anon/authenticated. Create inert stubs first;
      // 0030 detaches profiles from auth.users and 0031 re-points identity to
      // Better Auth's "user" table, so nothing here reaches production data.
      // On Supabase itself every statement is a no-op (`if not exists` /
      // duplicate_object), so the legacy fallback keeps working unchanged.
      // Privilege failures are caught per statement: a migrator role without
      // CREATEROLE on a strict host skips the stub and the first migration
      // that needs it fails cleanly (rolled back) instead of the bootstrap
      // aborting the whole run before the lock-aware path even starts.
      // Everything in this block runs INSIDE the advisory lock.
      await sql.unsafe(`
        do $bootstrap$
        begin
          begin
            create schema if not exists auth;
          exception when insufficient_privilege then
            raise notice 'bootstrap: auth schema exists or cannot be created; continuing';
          end;
          begin
            create schema if not exists storage;
          exception when insufficient_privilege then
            raise notice 'bootstrap: storage schema exists or cannot be created; continuing';
          end;
          begin
            create table if not exists auth.users (
              id uuid primary key,
              email text,
              raw_user_meta_data jsonb not null default '{}'::jsonb
            );
          exception when insufficient_privilege or duplicate_object or invalid_schema_name then
            raise notice 'bootstrap: auth.users stub skipped; continuing';
          end;
          begin
            create table if not exists storage.buckets (
              id text primary key,
              name text not null,
              public boolean not null default false
            );
          exception when insufficient_privilege or duplicate_object or invalid_schema_name then
            raise notice 'bootstrap: storage.buckets stub skipped; continuing';
          end;
          begin
            create role anon nologin;
          exception when duplicate_object or insufficient_privilege then null;
          end;
          begin
            create role authenticated nologin;
          exception when duplicate_object or insufficient_privilege then null;
          end;
          begin
            create role service_role nologin bypassrls;
          exception when duplicate_object or insufficient_privilege then null;
          end;
        end
        $bootstrap$;
      `);

      // The ledger lives in `public`, which PostgREST exposes. It is created at
      // runtime (after migration 0023 has run), so it must lock itself down:
      // RLS with no policies plus an explicit revoke from the browser roles.
      await sql.unsafe(`
        create table if not exists ${LEDGER} (
          filename text primary key,
          checksum text not null,
          applied_at timestamptz not null default now()
        );
        alter table ${LEDGER} enable row level security;
        do $ledger$
        begin
          if to_regrole('anon') is not null then
            execute 'revoke all on table ${LEDGER} from anon';
          end if;
          if to_regrole('authenticated') is not null then
            execute 'revoke all on table ${LEDGER} from authenticated';
          end if;
        end
        $ledger$;
      `);

      // Re-read under the lock: another server or a parallel deploy may have
      // applied files between the pre-check and the lock.
      const { pending, drifted, unknown } = await plan();

      if (drifted.length > 0 || unknown.length > 0) {
        console.error(
          ['Refusing to migrate; nothing was applied.', '', ...refusalLines(drifted, unknown)].join(
            '\n',
          ),
        );
        process.exitCode = 1;
      } else if (pending.length === 0) {
        console.log(`Database is up to date (${files.length} migrations applied).`);
      } else {
        console.log(`Applying ${pending.length} of ${files.length} migration(s)…`);
        for (const item of pending) {
          // One transaction per file: a failing migration leaves the database
          // at the previous file, never half-applied, and is not recorded in
          // the ledger. The batch stops and the error names the file, so the
          // deploy fails while the old build is still serving.
          try {
            await sql.begin(async (tx) => {
              await tx.unsafe(`set local lock_timeout = ${LOCK_TIMEOUT_MS}`);
              await tx.unsafe(`set local statement_timeout = ${STATEMENT_TIMEOUT_MS}`);
              await tx.unsafe(item.text);
              await tx.unsafe(`insert into ${LEDGER} (filename, checksum) values ($1, $2)`, [
                item.file,
                item.checksum,
              ]);
            });
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            throw new Error(
              `Migration ${item.file} failed and was rolled back; it was not recorded ` +
                `in the ledger and no later migration was attempted. Fix ${item.file} ` +
                `(or add a corrective migration) and re-run. Original error: ${message}`,
            );
          }
          console.log(`  applied ${item.file}`);
        }
        console.log('All pending migrations applied.');
      }
    } finally {
      if (locked) {
        try {
          await sql.unsafe('select pg_advisory_unlock($1)', [LOCK_KEY]);
        } catch {
          // The closing connection releases the session lock regardless.
        }
      }
    }
  }
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Migration failed: ${message}`);
  if (
    /failed to connect|ECONNREFUSED|ENOTFOUND|tenant\/user|ERR_POSTGRES_CONNECTION/i.test(message)
  ) {
    console.error(
      [
        '',
        'The database could not be reached with these credentials. Common causes:',
        '  - postgresql is not running: systemctl status postgresql',
        '  - DATABASE_URL points at the wrong host/port/database/role',
        '  - pg_hba.conf rejects the connection (default Debian allows 127.0.0.1)',
        '  - the connection string still points at the old Supabase project',
      ].join('\n'),
    );
  }
  process.exitCode = 1;
} finally {
  await sql.close();
}
