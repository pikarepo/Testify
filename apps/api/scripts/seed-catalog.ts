import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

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

async function insert<T>(table: string, rows: unknown[]): Promise<T[]> {
  return rest<T[]>(`${table}?select=*`, {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(rows),
  });
}

/** Largest-remainder allocation so percentages always total exactly 100. */
function allocate(totalUnits: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) throw new Error('Cannot allocate zero weights.');
  const exact = weights.map((weight) => (weight * totalUnits) / sum);
  const units = exact.map((value) => Math.floor(value));
  const remainders = exact
    .map((value, index) => ({ index, remainder: value - units[index]! }))
    .sort((a, b) => b.remainder - a.remainder);
  let leftover = totalUnits - units.reduce((a, b) => a + b, 0);
  for (const { index } of remainders) {
    if (leftover <= 0) break;
    units[index]! += 1;
    leftover -= 1;
  }
  return units;
}

interface Category {
  id: string;
  name: string;
  description: string;
  weightPercent: number;
  sortOrder: number;
}

interface BankQuestion {
  categoryId: string;
  concept: string;
  difficulty: 'easy' | 'moderate' | 'difficult';
  type: 'conceptual' | 'scenario' | 'application' | 'analytical';
  prompt: string;
  options: string[];
  correctOption: number;
}

const bankDir = join(import.meta.dir, '../data/question-bank');
const categories = JSON.parse(readFileSync(join(bankDir, 'categories.json'), 'utf8')) as Category[];
const questionFiles = readdirSync(bankDir)
  .filter((file) => /^questions-\d+\.json$/.test(file))
  .sort();
const questions = questionFiles.flatMap(
  (file) => JSON.parse(readFileSync(join(bankDir, file), 'utf8')) as BankQuestion[],
);

const groups = [
  {
    title: 'Atoms & Materials',
    description: 'Atomic structure, shells, ions and material categories.',
    ids: ['atomic-structure', 'energy-levels-ions', 'categories-of-materials'],
  },
  {
    title: 'DC Fundamentals',
    description: 'Charge, voltage, current, resistance and Ohm’s law.',
    ids: [
      'charge-coulomb',
      'voltage',
      'current',
      'resistance-ohms-law',
      'ohms-law-calculations',
      'dc-vs-ac',
    ],
  },
  {
    title: 'Circuit Analysis',
    description: 'Series, parallel and combination network analysis.',
    ids: [
      'series-circuits',
      'kvl-series-sources',
      'voltage-dividers',
      'power-resistor-ratings',
      'parallel-circuits',
      'kcl-current-dividers',
      'series-parallel-concepts',
    ],
  },
  {
    title: 'Semiconductors',
    description: 'Band theory, carriers, doping and p-n junctions.',
    ids: ['semiconductors-band-theory'],
  },
];

const groupedIds = groups.flatMap((group) => group.ids);
if (groupedIds.length !== categories.length || new Set(groupedIds).size !== categories.length) {
  throw new Error('Chapter groups must contain every category exactly once.');
}

async function upsert<T>(table: string, rows: unknown[], onConflict: string): Promise<T[]> {
  return rest<T[]>(`${table}?on_conflict=${onConflict}&select=*`, {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify(rows),
  });
}

async function removeWhere(table: string, filter: string): Promise<void> {
  await rest(`${table}?${filter}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
}

const [semester] = await upsert<{ id: string }>(
  'semesters',
  [
    {
      code: 'fall-2026',
      name: 'Fall 2026',
      starts_on: '2026-08-01',
      ends_on: '2026-12-31',
    },
  ],
  'code',
);
const existingClass = await rest<Array<{ id: string }>>(
  `classes?code=eq.bscs-1a&select=id`,
);
const [classRoom] = existingClass.length
  ? existingClass
  : await insert<{ id: string }>('classes', [
      { code: 'bscs-1a', name: 'BSCS 1A', semester_id: semester!.id },
    ]);
const existingSubject = await rest<Array<{ id: string }>>(
  `subjects?slug=eq.applied-physics-electricity-semiconductors&select=id`,
);
const [subject] = existingSubject.length
  ? existingSubject
  : await insert<{ id: string }>('subjects', [
      {
        slug: 'applied-physics-electricity-semiconductors',
        name: 'Applied Physics – Electricity & Semiconductors',
        description: 'Electricity, circuits and semiconductor fundamentals.',
      },
    ]);
await upsert(
  'class_subjects',
  [{ class_id: classRoom!.id, subject_id: subject!.id }],
  'class_id,subject_id',
);
await removeWhere('questions', `subject_id=eq.${subject!.id}`);
await removeWhere('chapters', `subject_id=eq.${subject!.id}`);

const categoryById = new Map(categories.map((category) => [category.id, category]));
const categoryUnits = new Map(
  categories.map((category) => [category.id, Math.round(category.weightPercent * 100)]),
);
const chapterUnits = groups.map((group) =>
  group.ids.reduce((sum, id) => sum + (categoryUnits.get(id) ?? 0), 0),
);
if (chapterUnits.reduce((a, b) => a + b, 0) !== 10000) {
  throw new Error('Chapter weights must total 100%.');
}

const chapterRows = await insert<{ id: string; title: string }>(
  'chapters',
  groups.map((group, index) => ({
    subject_id: subject!.id,
    title: group.title,
    description: group.description,
    position: index,
    weight_percent: chapterUnits[index]! / 100,
  })),
);
const chapterByTitle = new Map(chapterRows.map((chapter) => [chapter.title, chapter.id]));

const topicRows: Array<{ chapter_id: string; title: string; description: string; position: number; weight_percent: number }> = [];
const topicByCategory = new Map<string, string>();
groups.forEach((group) => {
  const groupUnits = group.ids.map((id) => categoryUnits.get(id) ?? 0);
  const allocated = allocate(10000, groupUnits);
  group.ids.forEach((id, topicIndex) => {
    const category = categoryById.get(id)!;
    topicRows.push({
      chapter_id: chapterByTitle.get(group.title)!,
      title: category.name,
      description: category.description,
      position: topicIndex,
      weight_percent: allocated[topicIndex]! / 100,
    });
  });
});
const insertedTopics = await insert<{ id: string }>('topics', topicRows);
// Map back in insertion order: PostgREST returns rows in the order sent.
let topicIndex = 0;
for (const group of groups) {
  for (const id of group.ids) {
    topicByCategory.set(id, insertedTopics[topicIndex]!.id);
    topicIndex += 1;
  }
}

const positionByTopic = new Map<string, number>();
const questionRows = questions.map((question) => {
  const topicId = topicByCategory.get(question.categoryId);
  if (!topicId) throw new Error(`No topic mapped for ${question.categoryId}.`);
  const position = positionByTopic.get(topicId) ?? 0;
  positionByTopic.set(topicId, position + 1);
  return {
    subject_id: subject!.id,
    chapter_id: '',
    topic_id: topicId,
    prompt: question.prompt,
    concept: question.concept,
    difficulty: question.difficulty,
    type: question.type,
    options: question.options,
    correct_option: question.correctOption,
    position,
  };
});

// Fill chapter_id from the topic's parent chapter.
const topicToChapter = new Map<string, string>();
groups.forEach((group) => {
  const chapterId = chapterByTitle.get(group.title)!;
  group.ids.forEach((id) => topicToChapter.set(topicByCategory.get(id)!, chapterId));
});
for (const row of questionRows) {
  row.chapter_id = topicToChapter.get(row.topic_id)!;
}

await insert('questions', questionRows);

console.log(
  `Seeded ${semester!.id} / ${classRoom!.id} / ${subject!.id}: ` +
    `${chapterRows.length} chapters, ${insertedTopics.length} topics, ${questionRows.length} questions.`,
);
