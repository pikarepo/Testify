/**
 * Validates the pre-built Applied Physics catalog bank.
 *
 * The old apps/api/data/question-bank/ artifact (categories.json +
 * questions-N.json) no longer exists, so this script intentionally validates
 * the generated catalog import payloads in apps/api/data/catalog/applied-physics/
 * instead: the combined applied-physics.json plus any batch files. Each file
 * must be a valid CatalogImportDTO; the batch prompt sets must match the
 * combined file. This script never touches the database.
 *
 * Run with `bun scripts/validate-bank.ts`.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { CatalogImportDTOSchema, type CatalogImportDTO } from '../packages/shared/request-dtos/catalog.ts';

type QuestionDTO = CatalogImportDTO['chapters'][number]['topics'][number]['questions'][number];

const BANK_DIR = join(import.meta.dir, '../apps/api/data/catalog/applied-physics');
const MAIN_FILE = 'applied-physics.json';
const BATCH_FILES = readdirSync(BANK_DIR)
  .filter((file) => /^applied-physics-batch-\d+\.json$/.test(file))
  .sort();
const FILES = [MAIN_FILE, ...BATCH_FILES];

const problems: string[] = [];
const normalizePrompt = (prompt: string) => prompt.trim().replace(/\s+/g, ' ').toLowerCase();

function readCatalog(file: string): unknown {
  try {
    return JSON.parse(readFileSync(join(BANK_DIR, file), 'utf8'));
  } catch (error) {
    problems.push(`${file}: invalid JSON (${error instanceof Error ? error.message : String(error)})`);
    return undefined;
  }
}

/** Raw questions are inspected only to count omitted questionKind fields. */
function rawQuestions(data: unknown): Record<string, unknown>[] {
  if (!data || typeof data !== 'object') return [];
  const chapters = (data as { chapters?: unknown }).chapters;
  if (!Array.isArray(chapters)) return [];
  return chapters
    .flatMap((chapter: { topics?: unknown }) =>
      Array.isArray(chapter.topics) ? chapter.topics : [],
    )
    .flatMap((topic: { questions?: unknown }) =>
      Array.isArray(topic.questions) ? topic.questions : [],
    )
    .filter((question): question is Record<string, unknown> => !!question && typeof question === 'object');
}

function allQuestions(catalog: CatalogImportDTO): QuestionDTO[] {
  return catalog.chapters.flatMap((chapter) =>
    chapter.topics.flatMap((topic) => topic.questions),
  );
}

function checkQuestion(question: QuestionDTO, file: string, location: string): void {
  if (question.questionKind === 'mcq') {
    if (!question.options || question.options.length !== 4) {
      problems.push(`${file}: ${location} MCQ has ${question.options?.length ?? 0} options, expected 4`);
    }
    const correct = question.correctOption;
    if (correct === null || correct === undefined || !Number.isInteger(correct) || correct < 0 || correct > 3) {
      problems.push(`${file}: ${location} MCQ has invalid correctOption ${String(correct)}, expected 0-3`);
    }
    return;
  }
  if (!question.expectedAnswer?.trim()) {
    problems.push(`${file}: ${location} (${question.questionKind}) needs a non-empty expectedAnswer`);
  }
}

function checkWeights(catalog: CatalogImportDTO, file: string): void {
  const chapterSum = catalog.chapters.reduce((sum, chapter) => sum + chapter.weightPercent, 0);
  if (Math.abs(chapterSum - 100) > 0.1) {
    problems.push(`${file}: chapter weights sum to ${chapterSum.toFixed(2)}%, expected ~100%`);
  }
  for (const chapter of catalog.chapters) {
    const topicSum = chapter.topics.reduce((sum, topic) => sum + topic.weightPercent, 0);
    if (Math.abs(topicSum - 100) > 0.1) {
      problems.push(`${file}: topic weights in "${chapter.title}" sum to ${topicSum.toFixed(2)}%, expected ~100%`);
    }
  }
}

const promptSets = new Map<string, Set<string>>();
let mainCatalog: CatalogImportDTO | undefined;
let defaultedKinds = 0;

for (const file of FILES) {
  const raw = readCatalog(file);
  if (raw === undefined) continue;

  const parsed = CatalogImportDTOSchema.safeParse(raw);
  if (!parsed.success) {
    problems.push(`${file}: CatalogImportDTOSchema failed (${parsed.error.issues.length} issue(s))`);
    for (const issue of parsed.error.issues.slice(0, 20)) {
      console.error(` - ${file} ${issue.path.join('.')}: ${issue.message}`);
    }
    continue;
  }

  const catalog = parsed.data;
  checkWeights(catalog, file);

  const seen = new Map<string, string>();
  const prompts = new Set<string>();
  for (const [chapterIndex, chapter] of catalog.chapters.entries()) {
    for (const [topicIndex, topic] of chapter.topics.entries()) {
      for (const [questionIndex, question] of topic.questions.entries()) {
        const location = `chapters[${chapterIndex}].topics[${topicIndex}].questions[${questionIndex}]`;
        checkQuestion(question, file, location);
        const key = normalizePrompt(question.prompt);
        const previous = seen.get(key);
        if (previous) {
          problems.push(`${file}: duplicate prompt at ${location} (first at ${previous})`);
        } else {
          seen.set(key, location);
        }
        prompts.add(key);
      }
    }
  }
  promptSets.set(file, prompts);
  if (file === MAIN_FILE) {
    mainCatalog = catalog;
    defaultedKinds = rawQuestions(raw).filter((question) => question.questionKind === undefined).length;
  }
}

// Batch files are partitions of the combined file: their union must match it.
const mainPrompts = promptSets.get(MAIN_FILE);
if (mainPrompts) {
  const batchPrompts = new Set<string>();
  for (const file of BATCH_FILES) {
    for (const prompt of promptSets.get(file) ?? []) batchPrompts.add(prompt);
  }
  if (batchPrompts.size) {
    const missing = [...mainPrompts].filter((prompt) => !batchPrompts.has(prompt));
    const extra = [...batchPrompts].filter((prompt) => !mainPrompts.has(prompt));
    if (missing.length || extra.length) {
      problems.push(`batch prompt set differs from ${MAIN_FILE} (${missing.length} missing, ${extra.length} extra)`);
    }
  }
}

if (mainCatalog) {
  const catalog = mainCatalog;
  const questions = allQuestions(catalog);
  const tally = (key: 'difficulty' | 'type' | 'questionKind') => {
    const counts = new Map<string, number>();
    for (const question of questions) {
      counts.set(String(question[key]), (counts.get(String(question[key])) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  };
  const percent = (n: number) => `(${((n / questions.length) * 100).toFixed(1)}%)`;

  console.log(`Subject: ${catalog.subject?.name ?? 'unknown'}`);
  console.log(`Source: ${BANK_DIR}/${MAIN_FILE} (${BATCH_FILES.length} batch files cross-checked)`);
  console.log(`Questions: ${questions.length}`);
  console.log(`Chapters: ${catalog.chapters.length} (weights ${catalog.chapters.reduce((s, c) => s + c.weightPercent, 0).toFixed(2)}%)`);
  console.log(`Topics: ${catalog.chapters.reduce((sum, chapter) => sum + chapter.topics.length, 0)}`);
  console.log(`Omitted questionKind (defaults to mcq): ${defaultedKinds}`);

  console.log('\nChapter distribution:');
  for (const chapter of catalog.chapters) {
    const n = chapter.topics.reduce((sum, topic) => sum + topic.questions.length, 0);
    console.log(`  ${chapter.title.slice(0, 45).padEnd(46)} ${String(n).padStart(4)}  (${chapter.weightPercent}%)`);
  }
  for (const [label, key] of [['Difficulty', 'difficulty'], ['Question-type', 'type'], ['Question-kind', 'questionKind']] as const) {
    console.log(`\n${label} distribution:`);
    for (const [value, n] of tally(key)) {
      console.log(`  ${value.padEnd(12)} ${String(n).padStart(4)}  ${percent(n)}`);
    }
  }
}

if (problems.length) {
  console.error('\nQuestion bank is invalid:');
  for (const problem of problems) console.error(` - ${problem}`);
  process.exit(1);
}
console.log('\nQuestion bank is valid.');
