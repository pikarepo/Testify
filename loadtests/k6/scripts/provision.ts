/**
 * Provision a disposable k6 dataset: catalog fixtures, one enrollment code and
 * real Better Auth cookie sessions for N students plus one admin.
 *
 * Why a script: this app has no email/password provider (Google OAuth only), so
 * k6 cannot authenticate on its own. Better Auth's test-utils plugin can mint a
 * real session in-process, which is exactly what the integration suite already
 * does — this script reuses those helpers instead of duplicating them.
 *
 * Usage (from the repo root):
 *   NODE_ENV=test bun --env-file=apps/api/.env \
 *     loadtests/k6/scripts/provision.ts --students 60
 *   NODE_ENV=test bun --env-file=apps/api/.env \
 *     loadtests/k6/scripts/provision.ts --teardown
 *
 * Requirements:
 *   - NODE_ENV=test (enables the Better Auth test-utils plugin)
 *   - DATABASE_URL pointing at the SAME database the target API uses
 *   - the API reachable at API_BASE_URL (default http://127.0.0.1:8000)
 *
 * Never run this against production: it creates users and activates the dev
 * midterm. Use a cloned/disposable database.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

interface Classroom {
  id: string;
  code: string;
  name: string;
  semesterId: string;
  isActive: boolean;
}

interface Identified {
  id: string;
  title?: string;
  name?: string;
}

interface Midterm {
  id: string;
  isActive: boolean;
}

interface EnrollmentCodeView {
  id: string;
  code: string;
  label: string;
  isActive: boolean;
}

interface ProvisionedSession {
  id: string;
  role: 'admin' | 'student';
  email: string;
  cookie: string;
}

interface DatasetFile {
  meta: Record<string, unknown>;
  fixtures: Record<string, string | undefined>;
  sessions: ProvisionedSession[];
}

const USAGE = `
Provision a disposable load-test dataset for k6.

Options:
  --students <n>            Student accounts to create (default 60)
  --out <path>              Output file (default loadtests/k6/data/local.json)
  --seed                    Seed a minimal catalog when the database has none
  --allow-deployed-target   Allow running against an APP_URL that is https://
  --allow-db-name           Allow a database name without "test"/"staging"
  --teardown                Delete the students and enrollment code from the dataset
  --help                    Show this message

This script WRITES to the database in DATABASE_URL: it creates users, an
enrollment code, and (with --seed) a dev semester/class/midterm plus questions.
Only run it against a disposable or local database.
`;

const argv = process.argv.slice(2);

function has(flag: string): boolean {
  return argv.includes(`--${flag}`);
}

function arg(flag: string): string | undefined {
  const index = argv.indexOf(`--${flag}`);
  return index >= 0 ? argv[index + 1] : undefined;
}

function fail(message: string): never {
  console.error(`provision: ${message}`);
  process.exit(1);
}

if (has('help') || argv.includes('-h')) {
  console.log(USAGE.trim());
  process.exit(0);
}

const repoRoot = resolve(import.meta.dir, '../../..');
const outPath = resolve(repoRoot, arg('out') ?? 'loadtests/k6/data/local.json');
const requestedStudents = Number(arg('students') ?? 60);
const teardown = has('teardown');
const seedWhenEmpty = has('seed');
const allowDeployedTarget = has('allow-deployed-target');
const allowAnyDatabaseName = has('allow-db-name');

if (!Number.isFinite(requestedStudents) || requestedStudents < 1) {
  fail('--students must be a positive number.');
}

if (process.env.NODE_ENV !== 'test') {
  fail(
    'run with NODE_ENV=test so Better Auth test-utils can mint sessions ' +
      '(the root `bun run load:provision` script already does this).',
  );
}

if (!process.env.DATABASE_URL) {
  fail('DATABASE_URL is not set. Load apps/api/.env before running this script.');
}

/**
 * Last line of defence against pointing a data-creating script at a real
 * database. The name must contain "test" or "staging"; anything else is
 * refused unless --allow-db-name is passed deliberately.
 */
function disposableDatabase(): { name: string; host: string } {
  const url = process.env.DATABASE_URL as string;
  let parsed: URL;

  try {
    parsed = new URL(url);
  } catch {
    fail('DATABASE_URL is not a valid URL, so the database name cannot be verified.');
  }

  const name = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (!name) {
    fail('DATABASE_URL has no database name, so it cannot be verified as disposable.');
  }

  if (!/test|staging/i.test(name) && !allowAnyDatabaseName) {
    fail(
      `database "${name}" does not look disposable (it must contain "test" or "staging"). ` +
        'Refusing to create or delete users. Pass --allow-db-name only if you are certain.',
    );
  }

  // "testify" is the production database name in DEPLOY.md and it matches the
  // substring check, so call it out explicitly instead of implying safety.
  if (name.toLowerCase() === 'testify') {
    console.warn(
      'provision: warning — "testify" is the production database name from DEPLOY.md. ' +
        'It matches the "test" check but is not necessarily a test database. Verify the host.',
    );
  }

  return { name, host: parsed.host };
}

const database = disposableDatabase();

const appUrl = process.env.APP_URL ?? '';
if (appUrl.startsWith('https://') && !allowDeployedTarget) {
  fail(
    `APP_URL is ${appUrl}, which looks like a deployed environment. ` +
      'Refusing to create users there. If this really is a disposable staging ' +
      'database, pass --allow-deployed-target.',
  );
}

const apiBase = (process.env.API_BASE_URL ?? 'http://127.0.0.1:8000').replace(/\/+$/, '');
const EXAM_MAX_ATTEMPTS = Number(process.env.EXAM_MAX_ATTEMPTS ?? 3) || 3;
const ENROLLMENT_LABEL = 'k6 load test';
/** Ownership marker: teardown only deletes accounts with this email prefix. */
const LOADTEST_EMAIL_PREFIX = 'k6-';

async function main(): Promise<void> {
  const healthy = await fetch(`${apiBase}/health`, { signal: AbortSignal.timeout(5_000) })
    .then((response) => response.ok)
    .catch(() => false);

  if (!healthy) {
    fail(`the API at ${apiBase} is not healthy. Start it with \`bun run dev\` first.`);
  }

  // Imported lazily so env files are loaded before apps/api/lib/env.ts runs.
  const integration = await import('../../../apps/api/tests/helpers/integration.ts');
  const seed = await import('../../../apps/api/tests/helpers/seed.ts');
  const { apiCall, createUser, deleteUser, unwrap, adminEmail } = integration;

  const adminCookie = await seed.ensureAdminSession();

  if (teardown) {
    if (!existsSync(outPath)) fail(`nothing to tear down: ${outPath} does not exist.`);

    const existing = JSON.parse(readFileSync(outPath, 'utf8')) as DatasetFile;
    const allStudents = (existing.sessions ?? []).filter((session) => session.role === 'student');

    // Only ever delete accounts this tool created. A hand-edited dataset (or one
    // merged from another environment) must not be able to remove real users.
    const owned = allStudents.filter((session) =>
      String(session.email || '').startsWith(LOADTEST_EMAIL_PREFIX),
    );
    const skipped = allStudents.length - owned.length;

    for (const session of owned) {
      await deleteUser(session.id).catch(() => {});
    }

    if (skipped > 0) {
      console.warn(
        `provision: skipped ${skipped} student session(s) that were not created by this tool ` +
          `(emails must start with "${LOADTEST_EMAIL_PREFIX}").`,
      );
    }

    // Same rule for the enrollment code: delete only the labelled k6 code.
    const codeId = existing.fixtures?.enrollmentCodeId;
    if (codeId) {
      const codes = unwrap<EnrollmentCodeView[]>(
        await apiCall('/api/admin/enrollment-codes', { token: adminCookie }),
      );
      const ownedCode = codes.find((code) => code.id === codeId && code.label === ENROLLMENT_LABEL);

      if (ownedCode) {
        await apiCall(`/api/admin/enrollment-codes/${codeId}`, {
          token: adminCookie,
          method: 'DELETE',
        }).catch(() => {});
      } else {
        console.warn('provision: skipped the enrollment code; it is not the k6-managed code.');
      }
    }

    writeFileSync(
      outPath,
      `${JSON.stringify(
        {
          meta: { ...existing.meta, tornDownAt: new Date().toISOString() },
          fixtures: {},
          sessions: [],
        },
        null,
        2,
      )}\n`,
    );

    console.log(`provision: removed ${owned.length} load-test students from ${outPath}`);
    return;
  }

  let classesResult = await apiCall('/api/catalog/classes', { token: adminCookie });
  let classrooms = unwrap<Classroom[]>(classesResult);
  let seededCatalog = false;

  // Never mutate an existing catalog. Seeding is required only when the target
  // has no classes at all, and even then it is opt-in (--seed).
  if (classrooms.length === 0) {
    if (!seedWhenEmpty) {
      fail(
        'this database has no classes. Re-run with --seed to create a minimal dev catalog ' +
          '(semester, class, midterm, chapter, topic, 12 questions), or point at a seeded database.',
      );
    }

    console.log('provision: no catalog found; seeding a minimal dev catalog...');
    await seed.seedCatalog();
    seededCatalog = true;
    classesResult = await apiCall('/api/catalog/classes', { token: adminCookie });
    classrooms = unwrap<Classroom[]>(classesResult);
  }
  const classroom =
    classrooms.find((item) => item.code === 'bscs-1a') ??
    classrooms.find((item) => item.isActive) ??
    classrooms[0];

  if (!classroom) fail('no classes exist. Run `bun run seed:catalog` first.');

  const subjects = unwrap<Identified[]>(
    await apiCall(`/api/catalog/subjects?classId=${classroom.id}`, { token: adminCookie }),
  );
  const subject = subjects[0];
  const chapters = subject
    ? unwrap<Identified[]>(
        await apiCall(`/api/catalog/chapters?subjectId=${subject.id}`, { token: adminCookie }),
      )
    : [];
  const chapter = chapters[0];
  const topics = chapter
    ? unwrap<Identified[]>(
        await apiCall(`/api/catalog/topics?chapterId=${chapter.id}`, { token: adminCookie }),
      )
    : [];
  const midterms = unwrap<Midterm[]>(
    await apiCall('/api/catalog/midterms', { token: adminCookie }),
  );
  const midterm = midterms.find((item) => item.isActive) ?? midterms[0];

  // Reuse the labelled code if one exists: guest reads never consume uses, so a
  // single code serves every VU without exhausting its quota.
  const existingCodes = unwrap<EnrollmentCodeView[]>(
    await apiCall(`/api/admin/enrollment-codes?classId=${classroom.id}`, { token: adminCookie }),
  );
  let enrollmentCode = existingCodes.find(
    (item) => item.label === ENROLLMENT_LABEL && item.isActive,
  );

  if (!enrollmentCode) {
    enrollmentCode = unwrap<EnrollmentCodeView>(
      await apiCall('/api/admin/enrollment-codes', {
        token: adminCookie,
        method: 'POST',
        body: { classId: classroom.id, label: ENROLLMENT_LABEL, maxUses: null },
      }),
    );
  }

  const stamp = Date.now().toString(36);
  const sessions: ProvisionedSession[] = [
    { id: 'admin', role: 'admin', email: adminEmail, cookie: adminCookie },
  ];

  console.log(`provision: creating ${requestedStudents} student accounts...`);
  for (let index = 0; index < requestedStudents; index += 1) {
    const email = `${LOADTEST_EMAIL_PREFIX}${stamp}-${index}@gmail.com`;
    const user = await createUser({
      email,
      role: 'student',
      fullName: `k6 student ${index}`,
      classId: classroom.id,
      semesterId: classroom.semesterId,
    });
    sessions.push({ id: user.id, role: 'student', email, cookie: user.token });

    if ((index + 1) % 10 === 0 || index + 1 === requestedStudents) {
      console.log(`  ...${index + 1}/${requestedStudents}`);
    }
  }

  const data: DatasetFile = {
    meta: {
      generatedBy: 'loadtests/k6/scripts/provision.ts',
      generatedAt: new Date().toISOString(),
      target: apiBase,
      studentCount: requestedStudents,
      examMaxAttempts: EXAM_MAX_ATTEMPTS,
    },
    fixtures: {
      semesterId: classroom.semesterId,
      classId: classroom.id,
      className: classroom.name,
      subjectId: subject?.id,
      chapterId: chapter?.id,
      topicId: topics[0]?.id,
      midtermId: midterm?.id,
      enrollmentCode: enrollmentCode?.code,
      enrollmentCodeId: enrollmentCode?.id,
      studentId: sessions.find((session) => session.role === 'student')?.id,
    },
    sessions,
  };

  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(data, null, 2)}\n`);

  const capacity = requestedStudents * EXAM_MAX_ATTEMPTS;
  console.log('');
  console.log(`provision: wrote ${outPath}`);
  console.log(`  database ........ ${database.name} @ ${database.host}`);
  console.log('  data changes: student profiles, Better Auth users, one enrollment code');
  if (seededCatalog) {
    console.log('  catalog: a dev catalog was seeded (not reverted by --teardown)');
  }
  console.log(`  students ........ ${requestedStudents}`);
  console.log(`  graded capacity . ${capacity} attempts (EXAM_MAX_ATTEMPTS=${EXAM_MAX_ATTEMPTS})`);
  console.log(`  enrollment code . ${data.fixtures.enrollmentCode ?? '(none)'}`);
  console.log(`  target .......... ${apiBase}`);
  console.log('');
  console.log('Next: bun run load:smoke   (or load:test / load:stress / load:soak)');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : error);
  process.exit(1);
});
