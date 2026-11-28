import { readFileSync } from 'node:fs';

/**
 * Creates a default "Mid 1" for every active semester and backfills existing
 * catalog/quiz data into it. Idempotent: safe to run more than once.
 */
const envFile = new URL('../.env', import.meta.url);
for (const line of readFileSync(envFile, 'utf8').split('\n')) {
  const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (match && process.env[match[1]!] === undefined) {
    process.env[match[1]!] = match[2]!.replace(/^['"]|['"]$/g, '');
  }
}

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  throw new Error('Set SUPABASE_URL and SUPABASE_SECRET_KEY (run with --env-file=apps/api/.env).');
}

const headers: Record<string, string> = {
  apikey: key,
  Authorization: `Bearer ${key}`,
  'Content-Type': 'application/json',
};

async function rest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
  });
  if (!response.ok) {
    throw new Error(`${response.status} ${path}: ${await response.text()}`);
  }
  const text = await response.text();
  return (text ? JSON.parse(text) : null) as T;
}

async function getSetting<T>(settingKey: string): Promise<T | null> {
  const rows = await rest<Array<{ value: T }>>(`app_settings?key=eq.${settingKey}&select=value`);
  return rows[0]?.value ?? null;
}

async function setSetting(settingKey: string, value: unknown): Promise<void> {
  await rest('app_settings', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({
      key: settingKey,
      value,
      updated_at: new Date().toISOString(),
    }),
  });
}

interface MidtermRow {
  id: string;
  semesterId: string;
  code: string;
  name: string;
  position: number;
  isActive: boolean;
  subjectIds: string[];
  chapterIds: string[];
  createdAt: string;
  updatedAt: string;
}

const [semesterRows, classRows, classSubjectRows, subjectRows, chapterRows, storedMidterms, assignments] =
  await Promise.all([
    rest<Array<{ id: string; name: string; is_active: boolean }>>(
      'semesters?select=id,name,is_active',
    ),
    rest<Array<{ id: string; semester_id: string }>>('classes?select=id,semester_id'),
    rest<Array<{ class_id: string; subject_id: string }>>('class_subjects?select=class_id,subject_id'),
    rest<Array<{ id: string; is_active: boolean }>>('subjects?select=id,is_active'),
    rest<Array<{ id: string; subject_id: string }>>('chapters?select=id,subject_id'),
    getSetting<{ midterms: MidtermRow[] }>('midterms'),
    getSetting<Array<Record<string, unknown>>>('quiz_assignments'),
  ]);

const semesters = semesterRows.map((item) => ({
  id: item.id,
  name: item.name,
  isActive: item.is_active,
}));
const classes = classRows.map((item) => ({ id: item.id, semesterId: item.semester_id }));
const classSubjects = classSubjectRows.map((item) => ({
  classId: item.class_id,
  subjectId: item.subject_id,
}));
const subjects = subjectRows.map((item) => ({ id: item.id, isActive: item.is_active }));
const chapters = chapterRows.map((item) => ({ id: item.id, subjectId: item.subject_id }));

const midterms: MidtermRow[] = storedMidterms?.midterms ?? [];
const activeSubjectIds = new Set(subjects.filter((subject) => subject.isActive).map((s) => s.id));

for (const semester of semesters.filter((item) => item.isActive)) {
  if (midterms.some((item) => item.semesterId === semester.id && item.code === 'mid-1')) {
    continue;
  }
  const semesterClassIds = new Set(
    classes.filter((item) => item.semesterId === semester.id).map((item) => item.id),
  );
  const subjectIds = [
    ...new Set(
      classSubjects
        .filter((item) => semesterClassIds.has(item.classId) && activeSubjectIds.has(item.subjectId))
        .map((item) => item.subjectId),
    ),
  ];
  const subjectSet = new Set(subjectIds);
  const chapterIds = chapters
    .filter((item) => subjectSet.has(item.subjectId))
    .map((item) => item.id);
  const now = new Date().toISOString();
  midterms.push({
    id: crypto.randomUUID(),
    semesterId: semester.id,
    code: 'mid-1',
    name: 'Mid 1',
    position: 0,
    isActive: true,
    subjectIds,
    chapterIds,
    createdAt: now,
    updatedAt: now,
  });
  console.log(
    `Created Mid 1 for ${semester.name}: ${subjectIds.length} subjects, ${chapterIds.length} chapters`,
  );
}

await setSetting('midterms', { midterms });

if (Array.isArray(assignments)) {
  const midBySemester = new Map(
    midterms.filter((item) => item.code === 'mid-1').map((item) => [item.semesterId, item.id]),
  );
  const classById = new Map(classes.map((item) => [item.id, item]));
  let changed = false;
  for (const assignment of assignments) {
    if (assignment.midtermId) continue;
    const classroom = classById.get(String(assignment.classId));
    const midId = classroom ? midBySemester.get(classroom.semesterId) : undefined;
    if (midId) {
      assignment.midtermId = midId;
      changed = true;
    }
  }
  if (changed) {
    await setSetting('quiz_assignments', assignments);
    console.log('Backfilled existing quizzes into Mid 1.');
  }
}

console.log(`Done. ${midterms.length} midterm(s) configured.`);
