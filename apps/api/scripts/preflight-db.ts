/**
 * Pre-deploy gate for the self-hosted stack.
 *
 *   bun --env-file=apps/api/.env apps/api/scripts/preflight-db.ts
 *
 * Runs AFTER migrations and BEFORE the running stack is stopped. It checks the
 * things a restart would otherwise discover too late:
 *
 *   - DATABASE_URL is set and the database accepts the connection
 *   - the Better Auth and application tables exist (schema was migrated)
 *   - the pgcrypto extension the migrations rely on is installed
 *   - the local storage root is writable when STORAGE_DRIVER=local
 *   - Redis is configured (rate limiting uses the in-memory fallback without it)
 *
 * Exit code 0 means it is safe to swap the build. Any other code aborts the
 * deploy while the previous process is still serving traffic.
 */
import { constants } from 'node:fs';
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { Client } from 'pg';

const REQUIRED_TABLES = [
  'public.profiles',
  'public.security_settings',
  'public.questions',
  'public.attempts',
  'public.schema_migrations',
  'public."user"',
  'public.session',
  'public.account',
] as const;

function describeTarget(value: string): string {
  try {
    const parsed = new URL(value);
    return `${parsed.hostname}:${parsed.port || '5432'}${parsed.pathname} as ${parsed.username}`;
  } catch {
    return 'unparseable connection string';
  }
}

function fail(message: string): never {
  console.error(`preflight: ${message}`);
  process.exit(1);
}

const databaseUrl = process.env.DATABASE_URL ?? '';

if (!databaseUrl) {
  fail(
    [
      'DATABASE_URL is not set.',
      '',
      'Add the self-hosted Postgres connection string to apps/api/.env on this server:',
      '  DATABASE_URL=postgresql://testify:<password>@127.0.0.1:5432/testify',
      '',
      'The app cannot serve requests without it, so the deploy was stopped',
      'before the running stack was touched.',
    ].join('\n'),
  );
}

const client = new Client({
  connectionString: databaseUrl,
  connectionTimeoutMillis: 10_000,
});

console.log(`preflight: database target ${describeTarget(databaseUrl)}`);

try {
  await client.connect();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  fail(
    [
      `could not connect to Postgres: ${message}`,
      '',
      'Common causes on the VPS:',
      '  - postgresql is not running: systemctl status postgresql',
      '  - the role/database/password in DATABASE_URL is wrong',
      '  - pg_hba.conf rejects 127.0.0.1 (default Debian config allows it)',
      '  - the connection string still points at Supabase',
    ].join('\n'),
  );
}

try {
  const version = await client.query<{ version: string }>('select version() as version');
  console.log(`preflight: connected — ${version.rows[0]?.version.split(',')[0] ?? 'unknown'}`);

  const missing: string[] = [];
  for (const table of REQUIRED_TABLES) {
    const result = await client.query<{ present: boolean }>(
      'select to_regclass($1) is not null as present',
      [table],
    );
    if (!result.rows[0]?.present) missing.push(table);
  }

  if (missing.length > 0) {
    fail(
      [
        `schema is incomplete, missing: ${missing.join(', ')}`,
        '',
        'Run the migrations first:',
        '  bun run migrations:apply',
      ].join('\n'),
    );
  }
  console.log(`preflight: ${REQUIRED_TABLES.length} required tables present`);

  const extension = await client.query<{ present: boolean }>(
    "select exists(select 1 from pg_extension where extname = 'pgcrypto') as present",
  );
  if (!extension.rows[0]?.present) {
    fail(
      [
        'the pgcrypto extension is missing.',
        '',
        'Create it as a superuser once:',
        '  psql -d testify -c "create extension if not exists pgcrypto;"',
      ].join('\n'),
    );
  }
  console.log('preflight: pgcrypto present');
} finally {
  await client.end();
}

const storageDriver = process.env.STORAGE_DRIVER === 's3' ? 's3' : 'local';
if (storageDriver === 'local') {
  const storageRoot = process.env.STORAGE_ROOT || join(process.cwd(), '.local/storage');
  if (!process.env.STORAGE_ROOT && process.env.NODE_ENV === 'production') {
    console.warn(
      'preflight: STORAGE_ROOT is not set; uploads will go to ' +
        `${storageRoot} and are not covered by a dedicated backup. Set an absolute path.`,
    );
  }
  try {
    await access(storageRoot, constants.W_OK);
    console.log(`preflight: storage writable at ${storageRoot}`);
  } catch {
    console.warn(
      `preflight: storage root ${storageRoot} does not exist yet; the API will create it on first upload.`,
    );
  }
}

if (!process.env.REDIS_URL) {
  console.warn(
    'preflight: REDIS_URL is not set; rate limits fall back to per-process memory and reset on restart.',
  );
} else {
  console.log('preflight: REDIS_URL configured');
}

console.log('preflight: ok');
