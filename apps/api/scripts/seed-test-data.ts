import { readFileSync } from 'node:fs';

/**
 * Small, self-contained catalog for verifying midterm/quiz flows.
 *
 *   bun --env-file=.env run scripts/seed-test-data.ts         # seed
 *   bun --env-file=.env run scripts/seed-test-data.ts clean   # remove it again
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
if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SECRET_KEY.');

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
  if (!response.ok) throw new Error(`${response.status} ${path}: ${await response.text()}`);
  const text = await response.text();
  return (text ? JSON.parse(text) : null) as T;
}

function insert<T>(table: string, rows: unknown[]): Promise<T[]> {
  return rest<T[]>(`${table}?select=*`, {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify(rows),
  });
}

async function getSetting<T>(settingKey: string): Promise<T | null> {
  const rows = await rest<Array<{ value: T }>>(`app_settings?key=eq.${settingKey}&select=value`);
  return rows[0]?.value ?? null;
}

async function setSetting(settingKey: string, value: unknown): Promise<void> {
  await rest('app_settings', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ key: settingKey, value, updated_at: new Date().toISOString() }),
  });
}

const SUBJECT_A = 'ae366bee-8eac-4a53-9750-a678c5c527e3';
const SUBJECT_B = '05302157-8bb6-4e40-b7d7-d6aba805368f';
const CHAPTER_A1 = 'fab70231-33e4-4c38-9efb-a3fb2f9434bb';
const CHAPTER_A2 = 'a0d80013-b541-4418-b3a2-b691338c61e5';
const CHAPTER_B1 = '6038ae89-a36c-4067-b142-46f066eeb037';
const TOPIC_A1 = '68967dce-384f-44ee-8db6-7ba89cf0c6f2';
const TOPIC_A2 = '75686e54-5bed-4228-8186-56389796f5a0';
const TOPIC_B1 = '95391b00-4ddc-4b8c-89f8-81be553041bb';
const MID1 = '72f902de-6981-47bc-97ab-217988d7fca2';
const MID2 = 'f3b60bd4-bf2b-441b-ad26-575a1f6ff5b9';
const ASSIGN1 = '2f748088-f128-4660-afcf-2e99b05a4399';
const ASSIGN2 = 'e1cf59bf-b34e-43df-b5a3-a6b58d01fbf0';
const TEST_SUBJECT_IDS = [SUBJECT_A, SUBJECT_B];
const TEST_MID_IDS = [MID1, MID2];

const clean = process.argv.includes('clean');

if (clean) {
  const inSubjects = TEST_SUBJECT_IDS.join(',');
  await rest(`class_subjects?subject_id=in.(${inSubjects})`, {
    method: 'DELETE',
    headers: { Prefer: 'return=minimal' },
  });
  await rest(`chapters?subject_id=in.(${inSubjects})`, {
    method: 'DELETE',
    headers: { Prefer: 'return=minimal' },
  });
  await rest(`subjects?id=in.(${inSubjects})`, {
    method: 'DELETE',
    headers: { Prefer: 'return=minimal' },
  });

  const stored = await getSetting<{ midterms: Array<{ id: string; code: string }> }>('midterms');
  if (stored) {
    // Also drop the empty placeholder mids created while wiring the feature up.
    const remove = new Set([
      ...TEST_MID_IDS,
      ...stored.midterms
        .filter((item) => item.code === 'mid' || item.code === 'mid-1')
        .map((item) => item.id),
    ]);
    await setSetting('midterms', { midterms: stored.midterms.filter((item) => !remove.has(item.id)) });
  }

  const assignments = await getSetting<Array<{ id: string }>>('quiz_assignments');
  if (Array.isArray(assignments)) {
    const remove = new Set([ASSIGN1, ASSIGN2]);
    await setSetting(
      'quiz_assignments',
      assignments.filter((item) => !remove.has(item.id)),
    );
  }
  console.log('Test catalog and midterms removed.');
  process.exit(0);
}

const [semesterRows, classRows] = await Promise.all([
  rest<Array<{ id: string }>>('semesters?select=id&is_active=eq.true&order=created_at&limit=1'),
  rest<Array<{ id: string; code: string }>>(
    'classes?select=id,code&is_active=eq.true&order=created_at&limit=1',
  ),
]);
const semesterId = semesterRows[0]?.id;
const classId = classRows[0]?.id;
if (!semesterId || !classId) throw new Error('Need an active semester and class before seeding.');

const now = new Date().toISOString();
await insert('subjects', [
  {
    id: SUBJECT_A,
    slug: 'test-physics-mid-1',
    name: 'Test Physics (Mid 1)',
    description: 'Temporary catalog used to verify midterm scoping.',
    is_active: true,
  },
  {
    id: SUBJECT_B,
    slug: 'test-digital-logic-mid-2',
    name: 'Test Digital Logic (Mid 2)',
    description: 'Temporary catalog for the second midterm.',
    is_active: true,
  },
]);
await insert('class_subjects', TEST_SUBJECT_IDS.map((id) => ({ class_id: classId, subject_id: id })));

await insert('chapters', [
  {
    id: CHAPTER_A1,
    subject_id: SUBJECT_A,
    title: 'Electricity Fundamentals',
    description: 'Charge, current and circuits.',
    position: 0,
    weight_percent: 60,
  },
  {
    id: CHAPTER_A2,
    subject_id: SUBJECT_A,
    title: 'Semiconductors',
    description: 'Diodes and transistors.',
    position: 1,
    weight_percent: 40,
  },
  {
    id: CHAPTER_B1,
    subject_id: SUBJECT_B,
    title: 'Logic Gates',
    description: 'Boolean algebra and gates.',
    position: 0,
    weight_percent: 100,
  },
]);

await insert('topics', [
  {
    id: TOPIC_A1,
    chapter_id: CHAPTER_A1,
    title: 'Charge and Current',
    description: 'Units and definitions.',
    position: 0,
    weight_percent: 50,
  },
  {
    id: TOPIC_A2,
    chapter_id: CHAPTER_A2,
    title: 'PN Junction',
    description: 'Diode behaviour.',
    position: 0,
    weight_percent: 50,
  },
  {
    id: TOPIC_B1,
    chapter_id: CHAPTER_B1,
    title: 'Boolean Algebra',
    description: 'Truth tables and simplification.',
    position: 0,
    weight_percent: 100,
  },
]);

const questionRows = [
  ...Array.from({ length: 6 }, (_, index) => ({
    id: crypto.randomUUID(),
    subject_id: SUBJECT_A,
    chapter_id: CHAPTER_A1,
    topic_id: TOPIC_A1,
    prompt: `Mid 1 electricity question ${index + 1}: what is the SI unit of electric current?`,
    concept: 'Electric current',
    difficulty: 'easy',
    type: 'conceptual',
    options: ['Ampere', 'Volt', 'Ohm', 'Watt'],
    correct_option: 0,
    position: index,
  })),
  ...Array.from({ length: 6 }, (_, index) => ({
    id: crypto.randomUUID(),
    subject_id: SUBJECT_A,
    chapter_id: CHAPTER_A2,
    topic_id: TOPIC_A2,
    prompt: `Mid 1 semiconductor question ${index + 1}: which device allows current in one direction?`,
    concept: 'PN junction',
    difficulty: 'moderate',
    type: 'conceptual',
    options: ['Diode', 'Resistor', 'Capacitor', 'Inductor'],
    correct_option: 0,
    position: index,
  })),
  ...Array.from({ length: 6 }, (_, index) => ({
    id: crypto.randomUUID(),
    subject_id: SUBJECT_B,
    chapter_id: CHAPTER_B1,
    topic_id: TOPIC_B1,
    prompt: `Mid 2 logic question ${index + 1}: which gate outputs true only when both inputs are true?`,
    concept: 'AND gate',
    difficulty: 'easy',
    type: 'conceptual',
    options: ['AND', 'OR', 'NOT', 'XOR'],
    correct_option: 0,
    position: index,
  })),
];
await insert('questions', questionRows);

const stored = await getSetting<{ midterms: Array<Record<string, unknown>> }>('midterms');
const midterms = stored?.midterms ?? [];
const upsert = (row: Record<string, unknown>) => {
  const index = midterms.findIndex((item) => item.id === row.id);
  if (index >= 0) midterms[index] = row;
  else midterms.push(row);
};
upsert({
  id: MID1,
  semesterId,
  code: 'test-mid-1',
  name: 'Test Mid 1',
  position: 0,
  isActive: true,
  subjectIds: [SUBJECT_A],
  chapterIds: [CHAPTER_A1, CHAPTER_A2],
  createdAt: now,
  updatedAt: now,
});
upsert({
  id: MID2,
  semesterId,
  code: 'test-mid-2',
  name: 'Test Mid 2',
  position: 1,
  isActive: true,
  subjectIds: [SUBJECT_B],
  chapterIds: [CHAPTER_B1],
  createdAt: now,
  updatedAt: now,
});
await setSetting('midterms', { midterms });

const storedAssignments = await getSetting<Array<Record<string, unknown>>>('quiz_assignments');
const assignments = Array.isArray(storedAssignments) ? storedAssignments : [];
const upsertAssignment = (row: Record<string, unknown>) => {
  const index = assignments.findIndex((item) => item.id === row.id);
  if (index >= 0) assignments[index] = row;
  else assignments.push(row);
};
const assignment = (id: string, midtermId: string, subjectId: string, title: string) => ({
  id,
  title,
  description: 'Temporary quiz used to verify midterm isolation.',
  classId,
  midtermId,
  studentId: null,
  subjectId,
  chapterId: null,
  topicIds: [],
  questionCount: 6,
  dueAt: null,
  isActive: true,
  createdAt: now,
  updatedAt: now,
  createdBy: null,
});
upsertAssignment(assignment(ASSIGN1, MID1, SUBJECT_A, 'Test Mid 1 Quiz'));
upsertAssignment(assignment(ASSIGN2, MID2, SUBJECT_B, 'Test Mid 2 Quiz'));
await setSetting('quiz_assignments', assignments);

console.log(
  `Seeded 2 midterms, 2 subjects, 3 chapters, 3 topics, ${questionRows.length} questions and 2 quizzes.`,
);
