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
 * A Postgres advisory lock serialises concurrent deploys (several servers or
 * an API restart racing the deploy job against the same database).
 */

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SQL } from 'bun';

const MIGRATIONS_DIR = join(import.meta.dir, '..', 'supabase', 'migrations');
const LEDGER = 'public.schema_migrations';
// Arbitrary but stable: every server must use the same key to serialise.
const LOCK_KEY = 8_427_311;

const dryRun = process.argv.includes('--dry-run');
const primaryUrl = process.env.DATABASE_URL;
const fallbackUrl = process.env.SUPABASE_DB_URL;

// Two different targets are ambiguous: the runner must never guess which
// database a deploy is about to change.
if (primaryUrl && fallbackUrl && primaryUrl !== fallbackUrl) {
  console.error(
    'Refusing to run: DATABASE_URL and SUPABASE_DB_URL point at different databases. ',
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

/** Pending files plus any already-applied file whose content changed. */
async function plan(): Promise<{
  pending: Array<{ file: string; text: string; checksum: string }>;
  drifted: string[];
}> {
  const applied = await readLedger();
  const pending: Array<{ file: string; text: string; checksum: string }> = [];
  const drifted: string[] = [];

  for (const file of files) {
    const text = readFileSync(join(MIGRATIONS_DIR, file), 'utf8');
    const checksum = checksumOf(text);
    const previous = applied.get(file);
    if (previous === undefined) pending.push({ file, text, checksum });
    else if (previous !== checksum) drifted.push(file);
  }

  return { pending, drifted };
}

try {
  if (dryRun) {
    const { pending, drifted } = await plan();
    console.log(`Dry run: ${pending.length} of ${files.length} migration(s) pending.`);
    for (const item of pending) console.log(`  would apply ${item.file}`);
    if (drifted.length > 0) {
      console.error(`Already applied but edited since: ${drifted.join(', ')}`);
      process.exitCode = 1;
    }
  } else {
    // A fresh self-hosted Postgres has none of Supabase's managed schemas or
    // browser roles, but the early migrations reference them: 0001/0017 need
    // auth.users, 0004 inserts into storage.buckets, and several migrations
    // grant to service_role/anon/authenticated. Create inert stubs first;
    // 0030 detaches profiles from auth.users and 0031 re-points identity to
    // Better Auth's "user" table, so nothing here reaches production data.
    // On Supabase itself every statement is a no-op (`if not exists` /
    // duplicate_object), so the legacy fallback keeps working unchanged.
    await sql.unsafe(`
      create schema if not exists auth;
      create table if not exists auth.users (
        id uuid primary key,
        email text,
        raw_user_meta_data jsonb not null default '{}'::jsonb
      );
      create schema if not exists storage;
      create table if not exists storage.buckets (
        id text primary key,
        name text not null,
        public boolean not null default false
      );
      do $roles$
      begin
        begin
          create role anon nologin;
        exception when duplicate_object then null;
        end;
        begin
          create role authenticated nologin;
        exception when duplicate_object then null;
        end;
        begin
          create role service_role nologin bypassrls;
        exception when duplicate_object then null;
        end;
      end
      $roles$;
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

    await sql.unsafe('select pg_advisory_lock($1)', [LOCK_KEY]);
    try {
      // Re-read under the lock: another server or a parallel deploy may have
      // applied files between the first read and the lock.
      const { pending, drifted } = await plan();

      if (drifted.length > 0) {
        console.error(
          [
            'These migrations were applied here before but their file changed:',
            ...drifted.map((file) => `  - ${file}`),
            '',
            'An applied migration must not be edited. Add a new migration instead.',
            'If the edit is intentional and safe to skip, record it manually:',
            `  update ${LEDGER} set checksum = '<sha256>' where filename = '<file>';`,
          ].join('\n'),
        );
        process.exitCode = 1;
      } else if (pending.length === 0) {
        console.log(`Database is up to date (${files.length} migrations applied).`);
      } else {
        console.log(`Applying ${pending.length} of ${files.length} migration(s)…`);
        for (const item of pending) {
          // One transaction per file: a failing migration leaves the database
          // at the previous file, never half-applied.
          await sql.begin(async (tx) => {
            await tx.unsafe(item.text);
            await tx.unsafe(`insert into ${LEDGER} (filename, checksum) values ($1, $2)`, [
              item.file,
              item.checksum,
            ]);
          });
          console.log(`  applied ${item.file}`);
        }
        console.log('All pending migrations applied.');
      }
    } finally {
      await sql.unsafe('select pg_advisory_unlock($1)', [LOCK_KEY]);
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
