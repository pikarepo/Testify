/**
 * Migration verifier.
 *
 * Applies `supabase/migrations/*.sql` in filename order to a brand-new Postgres
 * (PGlite, Postgres 17 in WASM) that carries the minimum Supabase platform
 * objects the migrations assume — `auth.users`, `storage.buckets` and the
 * anon/authenticated/service_role roles — then exercises the result, then
 * applies the whole set a SECOND time to the populated database.
 *
 *   bun run migrations:verify
 *
 * The second pass matters when more than one server exists: a new server needs
 * the first pass to work, and every server that already ran an older subset
 * needs the second pass too. Exit code 0 means both are safe.
 *
 * This catches ordering, syntax, dependency and replay mistakes. It does not
 * replace applying the files to a real Supabase project once, because the
 * platform's own schema (auth/storage) is shimmed here.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const migrationsDir = join(import.meta.dir, '..', 'supabase', 'migrations');

const failures: string[] = [];
function check(name: string, ok: boolean, detail?: unknown): void {
  if (ok) {
    console.log(`  ok    ${name}`);
    return;
  }
  failures.push(name);
  console.log(`  FAIL  ${name}${detail === undefined ? '' : ` -> ${JSON.stringify(detail)}`}`);
}

/** Minimum Supabase surface the migrations reference. */
const SUPABASE_SHIM = `
  create schema if not exists auth;
  create table if not exists auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
  );

  create schema if not exists storage;
  create table if not exists storage.buckets (
    id text primary key,
    name text not null,
    public boolean not null default false,
    created_at timestamptz not null default now()
  );
`;

const ROLES = ['anon', 'authenticated', 'service_role'];

const files = readdirSync(migrationsDir)
  .filter((file) => file.endsWith('.sql'))
  .sort();

if (files.length === 0) {
  console.error(`No .sql migrations found in ${migrationsDir}`);
  process.exit(1);
}

// 0001 runs `create extension if not exists pgcrypto`, so load the module the
// same way a Supabase project has it available.
const db = new PGlite({ extensions: { pgcrypto } });

console.log('Supabase shim');
await db.exec(SUPABASE_SHIM);
for (const role of ROLES) {
  await db.exec(`create role ${role} nologin`);
}
const extensions = await db.query<{ name: string }>(
  "select name from pg_available_extensions where name = 'pgcrypto'",
);
check('pgcrypto extension available', extensions.rows.length === 1);
console.log(`  ok    auth.users, storage.buckets, roles ${ROLES.join('/')}`);

/** Applies every migration in order. Stops at the first failure to avoid noise. */
async function applyAll(label: string): Promise<boolean> {
  console.log(`\n${label} (${files.length} files)`);
  for (const file of files) {
    const sql = readFileSync(join(migrationsDir, file), 'utf8');
    const startedAt = performance.now();
    try {
      await db.exec(sql);
      const ms = Math.max(1, Math.round(performance.now() - startedAt));
      console.log(`  ok    ${file} (${ms}ms)`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.log(`  FAIL  ${file} -> ${message}`);
      failures.push(`${label}: ${file}`);
      return false;
    }
  }
  return true;
}

async function one<T = Record<string, unknown>>(
  sql: string,
  params?: unknown[],
): Promise<T | undefined> {
  const result = await db.query<T>(sql, params);
  return result.rows[0];
}

async function all<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]> {
  const result = await db.query<T>(sql, params);
  return result.rows;
}

function jsonb(value: unknown): any {
  return typeof value === 'string' ? JSON.parse(value) : value;
}

const firstPassOk = await applyAll('Applying migrations to an empty database');

// Catalog payload used by the smoke checks: two chapter-mirror topics with no
// questions (one exact, one differing only in case and inner whitespace; both
// must be dropped), one real topic, and one same-named topic that does carry a
// written-answer question (must be kept).
const mcq = (prompt: string, answer: string) => ({
  prompt,
  concept: 'binary',
  difficulty: 'easy',
  type: 'conceptual',
  questionKind: 'mcq',
  options: [answer, 'wrong', 'wrong', 'wrong'],
  correctOption: 0,
  position: 0,
});
const payload = {
  semester: { code: 'fall-2026', name: 'Fall 2026' },
  class: { code: 'bs-cs-1a', name: 'BS CS 1A' },
  subject: { slug: 'ict', name: 'ICT', description: 'Introduction to computing' },
  midterm: { code: 'mid-1', name: 'Midterm 1', position: 0, isActive: true },
  chapters: [
    {
      title: 'Conversions: Binary',
      weightPercent: 50,
      topics: [
        { title: 'Conversions: Binary', weightPercent: 50, questions: [] },
        { title: '  conversions:   BINARY  ', weightPercent: 0, questions: [] },
        {
          title: 'Binary to Decimal',
          weightPercent: 50,
          questions: [mcq('What is 1010 in decimal?', '10'), mcq('What is 1111 in decimal?', '15')],
        },
      ],
    },
    {
      title: 'The System Unit',
      weightPercent: 50,
      topics: [
        {
          title: 'The System Unit',
          weightPercent: 100,
          questions: [
            {
              prompt: 'Define the system unit.',
              concept: 'system unit',
              difficulty: 'easy',
              type: 'conceptual',
              questionKind: 'short_answer',
              expectedAnswer: 'The case that houses the main components.',
              answerHint: 'Think about the housing.',
              position: 0,
            },
          ],
        },
      ],
    },
  ],
};

async function importCatalog(): Promise<any> {
  const row = await one<{ result: unknown }>(
    'select public.import_catalog_bulk($1::jsonb) as result',
    [JSON.stringify(payload)],
  );
  return jsonb(row?.result);
}

if (firstPassOk) {
  console.log('\nPost-migration checks');

  const tables = await all<{ table_name: string }>(
    `select table_name from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'
      order by table_name`,
  );
  const tableNames = tables.map((row) => row.table_name);
  for (const expected of [
    'attempts',
    'attempt_responses',
    'chapter_content_folders',
    'chapter_contents',
    'chapters',
    'class_subjects',
    'classes',
    'midterms',
    'profiles',
    'questions',
    'security_settings',
    'semesters',
    'subjects',
    'topics',
  ]) {
    check(`table public.${expected}`, tableNames.includes(expected));
  }
  console.log(`        (${tableNames.length} public tables)`);

  // Name-based so a signature change does not make this check lie.
  for (const fn of [
    'handle_new_user',
    'import_catalog_bulk',
    'import_catalog_bulk_base',
    'catalog_payload_without_mirror_topics',
    'submit_attempt',
  ]) {
    const row = await one<{ count: number }>(
      `select count(*)::int as count
         from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = $1`,
      [fn],
    );
    check(`function public.${fn}`, (row?.count ?? 0) >= 1, row);
  }

  const rls = await one<{ protected: number; total: number }>(
    `select
       count(*) filter (where c.relrowsecurity) as protected,
       count(*) as total
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'`,
  );
  check(
    `RLS enabled on public tables (${rls?.protected}/${rls?.total})`,
    (rls?.protected ?? 0) > 0,
  );

  const bucket = await one<{ id: string }>(
    "select id from storage.buckets where id = 'chapter-content'",
  );
  check('storage bucket chapter-content exists', bucket?.id === 'chapter-content');

  // Profile trigger on Better Auth's user table (0031 moved it off auth.users).
  await db.query(
    `insert into public."user" (id, name, email, "emailVerified")
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Ali Student', 'student@example.com', true)`,
  );
  const profile = await one<{ email: string; full_name: string; role: string }>(
    `select email, full_name, role::text as role from public.profiles
      where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'`,
  );
  check(
    'inserting a Better Auth user creates a student profile',
    profile?.email === 'student@example.com' &&
      profile?.full_name === 'Ali Student' &&
      profile?.role === 'student',
    profile,
  );

  const first = await importCatalog();
  check('import creates both chapters', first?.chaptersCreated === 2, first);
  check(
    'import creates only the 2 real topics (mirror dropped)',
    first?.topicsCreated === 2,
    first,
  );
  check('import creates 3 questions', first?.questionsCreated === 3, first);
  check('import returns a subjectId', typeof first?.subjectId === 'string', first);

  const mirror = await one<{ count: number }>(
    `select count(*)::int as count from public.topics
      where regexp_replace(lower(btrim(title)), '\\s+', ' ', 'g') = 'conversions: binary'`,
  );
  check(
    'no topic mirrors its chapter title (case/whitespace variants too)',
    mirror?.count === 0,
    mirror,
  );

  const directCheck = await one<{ definition: string }>(
    `select pg_get_constraintdef(oid) as definition
       from pg_constraint
      where conrelid = 'public.questions'::regclass
        and contype = 'c'
        and conname = 'questions_type_check'`,
  );
  check(
    'questions.type CHECK allows the direct style',
    (directCheck?.definition ?? '').includes('direct'),
    directCheck,
  );

  const directInsert = await one<{ type: string }>(
    `update public.questions set type = 'direct'
      where prompt = 'Define the system unit.'
     returning type`,
  );
  check('a question can be stored with type=direct', directInsert?.type === 'direct', directInsert);

  const unicodeKey = await one<{ same: boolean }>(
    `select public.catalog_title_key($1) = public.catalog_title_key($2) as same`,
    ['Café   quiz', `Cafe\u0301\u00a0 quiz`],
  );
  check(
    'catalog title key folds NFC, NBSP and whitespace runs',
    unicodeKey?.same === true,
    unicodeKey,
  );

  const written = await one<{ question_kind: string; expected_answer: string }>(
    `select question_kind, expected_answer from public.questions
      where prompt = 'Define the system unit.'`,
  );
  check(
    'written-answer question keeps kind and expected answer',
    written?.question_kind === 'short_answer' &&
      written?.expected_answer === 'The case that houses the main components.',
    written,
  );

  const second = await importCatalog();
  check('re-import creates no chapters', second?.chaptersCreated === 0, second);
  check('re-import creates no topics', second?.topicsCreated === 0, second);
  check('re-import creates no duplicate questions', second?.questionsCreated === 0, second);

  const totals = await one<{ topics: number; questions: number }>(
    `select
       (select count(*)::int from public.topics) as topics,
       (select count(*)::int from public.questions) as questions`,
  );
  check('final topics = 2', totals?.topics === 2, totals);
  check('final questions = 3', totals?.questions === 3, totals);
}

// Second pass: the same files against the now-populated database. Every server
// that already ran an older subset of these migrations must survive this.
const replayOk = firstPassOk
  ? await applyAll('Replaying migrations on the populated database')
  : false;

if (replayOk) {
  console.log('\nPost-replay checks');

  const totals = await one<{ topics: number; questions: number; profiles: number }>(
    `select
       (select count(*)::int from public.topics) as topics,
       (select count(*)::int from public.questions) as questions,
       (select count(*)::int from public.profiles) as profiles`,
  );
  check(
    'replay preserves catalog data (2 topics, 3 questions)',
    totals?.topics === 2 && totals?.questions === 3,
    totals,
  );
  check('replay preserves profiles', totals?.profiles === 1, totals);

  const afterReplay = await importCatalog();
  check('importer still works after replay', afterReplay?.topicsCreated === 0, afterReplay);

  const finalTotals = await one<{ topics: number; questions: number }>(
    `select
       (select count(*)::int from public.topics) as topics,
       (select count(*)::int from public.questions) as questions`,
  );
  check(
    'no duplicates introduced by replay/import',
    finalTotals?.topics === 2 && finalTotals?.questions === 3,
    finalTotals,
  );
}

// A node that ran up to 0015 while it still allowed two active attempts per
// student must also migrate cleanly: 0016's unique index would otherwise abort
// the whole deploy. 0015_zz voids the older duplicate before 0016 runs.
console.log('\nMigrating a node with duplicate active attempts');
const dirtyDb = new PGlite({ extensions: { pgcrypto } });
await dirtyDb.exec(SUPABASE_SHIM);
for (const role of ROLES) {
  await dirtyDb.exec(`create role ${role} nologin`);
}
const boundary = '0015_zz_prepare_active_attempts.sql';
let dirtyPassOk = true;
for (const file of files.filter((name) => name < boundary)) {
  try {
    await dirtyDb.exec(readFileSync(join(migrationsDir, file), 'utf8'));
  } catch (error) {
    console.log(`  FAIL  ${file} -> ${String(error)}`);
    failures.push(`dirty db: ${file}`);
    dirtyPassOk = false;
    break;
  }
}

if (dirtyPassOk) {
  await dirtyDb.query(
    `insert into auth.users (id, email, raw_user_meta_data)
     values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'dirty@example.com', '{}'::jsonb)`,
  );
  await dirtyDb.query(
    `insert into public.attempts (student_id, questions, question_count, started_at)
     values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '[]'::jsonb, 0, now() - interval '2 days'),
            ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '[]'::jsonb, 0, now())`,
  );
  for (const file of files.filter((name) => name >= boundary)) {
    try {
      await dirtyDb.exec(readFileSync(join(migrationsDir, file), 'utf8'));
    } catch (error) {
      console.log(`  FAIL  ${file} -> ${String(error)}`);
      failures.push(`dirty db: ${file}`);
      dirtyPassOk = false;
      break;
    }
  }
}

if (dirtyPassOk) {
  const attempts = await dirtyDb.query<{ voided: number; active: number }>(
    `select count(*) filter (where voided_at is not null)::int as voided,
            count(*) filter (where voided_at is null)::int as active
       from public.attempts`,
  );
  check(
    'duplicate active attempts are voided before the 0016 index',
    attempts.rows[0]?.voided === 1 && attempts.rows[0]?.active === 1,
    attempts.rows[0],
  );
}
await dirtyDb.close();

await db.close();

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed:`);
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}
console.log('\nFresh install and replay both pass.');
