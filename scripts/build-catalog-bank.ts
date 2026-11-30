/**
 * Builds an import-ready payload for `POST /api/catalog/import` from the
 * tab-separated question sources in `scripts/catalog-source/`.
 *
 * Source format (tab separated, one question per line):
 *   @chapter<TAB>Atomic Structure and Material Properties<TAB>33.33
 *   @topic<TAB>Atomic Structure Basics<TAB>6.57
 *   Question text?<TAB>Correct option<TAB>Wrong 1<TAB>Wrong 2<TAB>Wrong 3<TAB>concept<TAB>E|M|D<TAB>C|S|A|N
 *
 * Chapter/topic titles and weights come from `targets.json`, so partial banks
 * still produce a valid payload with the published structure and empty topics
 * wherever contributors have not authored questions yet.
 *
 * Options are shuffled deterministically per prompt, so the authored order never
 * leaks the key, and `correctOption` is recomputed from the shuffle.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CatalogImportDTOSchema } from '../packages/shared/request-dtos/catalog';

const SOURCE_DIR = join(import.meta.dir, 'catalog-source/applied-physics');
const OUT_DIR = join(import.meta.dir, '../apps/api/data/catalog/applied-physics');

const targets = JSON.parse(readFileSync(join(SOURCE_DIR, 'targets.json'), 'utf8')) as {
  subject: string;
  totalQuestions: number;
  chapters: {
    title: string;
    weight: number;
    topics: { title: string; weight: number; target: number }[];
  }[];
};

const DIFFICULTY = { E: 'easy', M: 'moderate', D: 'difficult' } as const;
const TYPES = { C: 'conceptual', S: 'scenario', A: 'application', N: 'analytical' } as const;

type DifficultyCode = keyof typeof DIFFICULTY;
type TypeCode = keyof typeof TYPES;

interface Authored {
  prompt: string;
  options: string[];
  concept: string;
  difficulty: DifficultyCode;
  type: TypeCode;
}

/** chapter title -> topic title -> questions. Multiple files may append to one topic. */
type QuestionBank = Map<string, Map<string, Authored[]>>;

const topicKey = (chapter: string, topic: string) => `${chapter}\u0000${topic}`;

const CANONICAL_CHAPTERS = new Set(targets.chapters.map((chapter) => chapter.title));
const CANONICAL_TOPICS = new Set(
  targets.chapters.flatMap((chapter) => chapter.topics.map((topic) => topicKey(chapter.title, topic.title))),
);

const errors: string[] = [];
const fail = (file: string, line: number, message: string) => {
  errors.push(`${file}:${line} ${message}`);
};

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic shuffle keeps the correct answer index unpredictable but stable. */
function shuffleOptions(prompt: string, correct: string, wrong: string[]) {
  const options = [correct, ...wrong];
  const random = rng(hash(prompt));
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [options[i], options[j]] = [options[j] as string, options[i] as string];
  }
  return { options, correctOption: options.indexOf(correct) };
}

function readSources(): QuestionBank {
  const files = readdirSync(SOURCE_DIR)
    .filter((file) => file.endsWith('.tsv'))
    .sort();
  if (files.length === 0) throw new Error(`No .tsv sources found in ${SOURCE_DIR}`);

  const bank: QuestionBank = new Map();
  const seenPrompts = new Map<string, string>();

  for (const file of files) {
    const lines = readFileSync(join(SOURCE_DIR, file), 'utf8').split('\n');
    let chapterTitle: string | undefined;
    let topicTitle: string | undefined;

    lines.forEach((raw, index) => {
      const lineNo = index + 1;
      const line = raw.replace(/\r$/, '');
      if (line.trim() === '' || line.startsWith('#')) return;

      const cells = line.split('\t').map((cell) => cell.trim());

      if (cells[0] === '@chapter') {
        const title = cells[1] ?? '';
        const weight = Number(cells[2] ?? '');
        if (title.length < 2 || title.length > 160) {
          fail(file, lineNo, `chapter title must be 2-160 chars, got "${title}"`);
        }
        if (!Number.isFinite(weight) || weight < 0 || weight > 100) {
          fail(file, lineNo, `chapter weight must be 0-100, got "${cells[2]}"`);
        }
        if (!CANONICAL_CHAPTERS.has(title)) {
          fail(file, lineNo, `unknown chapter title "${title}" (must match targets.json exactly)`);
        }
        chapterTitle = title;
        topicTitle = undefined;
        return;
      }

      if (cells[0] === '@topic') {
        if (!chapterTitle) return fail(file, lineNo, 'topic before any chapter');
        const title = cells[1] ?? '';
        const weight = Number(cells[2] ?? '');
        if (title.length < 2 || title.length > 160) {
          fail(file, lineNo, `topic title must be 2-160 chars, got "${title}"`);
        }
        if (!Number.isFinite(weight) || weight < 0 || weight > 100) {
          fail(file, lineNo, `topic weight must be 0-100, got "${cells[2]}"`);
        }
        if (!CANONICAL_TOPICS.has(topicKey(chapterTitle, title))) {
          fail(file, lineNo, `unknown topic "${title}" in chapter "${chapterTitle}" (must match targets.json exactly)`);
        }
        topicTitle = title;
        return;
      }

      if (!chapterTitle || !topicTitle) {
        return fail(file, lineNo, 'question before chapter/topic header');
      }
      if (cells.length !== 8) {
        return fail(file, lineNo, `expected 8 tab-separated fields, got ${cells.length}`);
      }

      const [prompt, correct, w1, w2, w3, concept, difficulty, type] = cells as [
        string, string, string, string, string, string, string, string,
      ];

      if (prompt.length < 10 || prompt.length > 600) {
        fail(file, lineNo, `prompt must be 10-600 chars, got ${prompt.length}`);
      }
      if (concept.length > 120) fail(file, lineNo, 'concept exceeds 120 chars');
      for (const option of [correct, w1, w2, w3]) {
        if (option.length < 1 || option.length > 200) {
          fail(file, lineNo, `option must be 1-200 chars, got "${option}"`);
        }
      }
      if (new Set([correct, w1, w2, w3]).size !== 4) {
        fail(file, lineNo, 'duplicate option text');
      }
      for (const option of [correct, w1, w2, w3]) {
        if (/^(all|none) of the above$/i.test(option)) {
          fail(file, lineNo, `avoid "${option}" as an option`);
        }
      }
      if (!(difficulty in DIFFICULTY)) fail(file, lineNo, `bad difficulty code "${difficulty}"`);
      if (!(type in TYPES)) fail(file, lineNo, `bad type code "${type}"`);

      const key = prompt.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
      const previous = seenPrompts.get(key);
      if (previous) {
        fail(file, lineNo, `duplicate prompt (also ${previous}): "${prompt.slice(0, 60)}"`);
      } else {
        seenPrompts.set(key, `${file}:${lineNo}`);
      }

      const chapterTopics = bank.get(chapterTitle) ?? new Map<string, Authored[]>();
      const questions = chapterTopics.get(topicTitle) ?? [];
      questions.push({
        prompt,
        options: [correct, w1, w2, w3],
        concept,
        difficulty: difficulty as DifficultyCode,
        type: type as TypeCode,
      });
      chapterTopics.set(topicTitle, questions);
      bank.set(chapterTitle, chapterTopics);
    });
  }

  return bank;
}

function buildPayload(bank: QuestionBank, keep?: (questionIndex: number) => boolean) {
  return {
    semester: {
      code: 'fall-2026',
      name: 'Fall 2026',
    },
    class: {
      code: 'bs-cs-1a',
      name: 'BS CS 1A',
    },
    subject: {
      slug: targets.subject,
      name: 'Applied Physics',
      description: 'Electricity, circuits, electronics and semiconductors',
    },
    midterm: { code: 'mid-1', name: 'Midterm 1', position: 0, isActive: true },
    chapters: targets.chapters.map((chapter, chapterIndex) => ({
      title: chapter.title,
      description: '',
      position: chapterIndex,
      weightPercent: chapter.weight,
      topics: chapter.topics.map((topic, topicIndex) => {
        const questions = bank.get(chapter.title)?.get(topic.title) ?? [];
        const selected = keep ? questions.filter((_, questionIndex) => keep(questionIndex)) : questions;
        return {
          title: topic.title,
          description: '',
          position: topicIndex,
          weightPercent: topic.weight,
          questions: selected.map((question, questionIndex) => {
            const { options, correctOption } = shuffleOptions(
              question.prompt,
              question.options[0] as string,
              question.options.slice(1),
            );
            return {
              prompt: question.prompt,
              concept: question.concept,
              difficulty: DIFFICULTY[question.difficulty],
              type: TYPES[question.type],
              questionKind: 'mcq' as const,
              expectedAnswer: null,
              answerHint: null,
              options,
              correctOption,
              position: questionIndex,
            };
          }),
        };
      }),
    })),
  };
}

const sources = readSources();

if (errors.length > 0) {
  console.error(`Source validation failed (${errors.length} issue(s)):`);
  for (const error of errors.slice(0, 60)) console.error(` - ${error}`);
  if (errors.length > 60) console.error(` ... and ${errors.length - 60} more`);
  process.exit(1);
}

function totalQuestions(payload: ReturnType<typeof buildPayload>): number {
  return payload.chapters.reduce(
    (sum, chapter) => sum + chapter.topics.reduce((inner, topic) => inner + topic.questions.length, 0),
    0,
  );
}

const full = buildPayload(sources);
const parsed = CatalogImportDTOSchema.safeParse(full);
if (!parsed.success) {
  console.error('Built payload failed CatalogImportDTOSchema:');
  for (const issue of parsed.error.issues) console.error(` - ${issue.path.join('.')}: ${issue.message}`);
  process.exit(1);
}

mkdirSync(OUT_DIR, { recursive: true });
const write = (name: string, payload: unknown) => {
  writeFileSync(join(OUT_DIR, name), `${JSON.stringify(payload, null, 2)}\n`);
  return name;
};

const files = [write('applied-physics.json', full)];

const BATCHES = 4;
for (let batch = 0; batch < BATCHES; batch++) {
  const payload = buildPayload(sources, (questionIndex) => questionIndex % BATCHES === batch);
  const batchParsed = CatalogImportDTOSchema.safeParse(payload);
  if (!batchParsed.success) {
    console.error(`Batch ${batch + 1} failed schema validation`);
    process.exit(1);
  }
  files.push(write(`applied-physics-batch-${batch + 1}.json`, payload));
}

const questions = full.chapters.flatMap((chapter) =>
  chapter.topics.flatMap((topic) => topic.questions.map((question) => ({ chapter: chapter.title, ...question }))),
);

const tally = (key: 'difficulty' | 'type') => {
  const counts = new Map<string, number>();
  for (const question of questions) counts.set(question[key], (counts.get(question[key]) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
};

console.log(`Built ${files.join(', ')} in ${OUT_DIR}`);
console.log(`Subject: Applied Physics | questions: ${totalQuestions(full)} | chapters: ${full.chapters.length} | topics: ${full.chapters.reduce((s, c) => s + c.topics.length, 0)}`);
console.log('\nChapter distribution:');
for (const chapter of full.chapters) {
  const count = chapter.topics.reduce((sum, topic) => sum + topic.questions.length, 0);
  const concepts = new Set(chapter.topics.flatMap((topic) => topic.questions.map((q) => q.concept))).size;
  console.log(`  ${String(count).padStart(4)}  ${String(chapter.weightPercent).padStart(5)}%  concepts ${String(concepts).padStart(3)}  ${chapter.title}`);
}
console.log('\nDifficulty:');
for (const [label, count] of tally('difficulty')) console.log(`  ${label.padEnd(10)} ${String(count).padStart(4)}  ${((count / questions.length) * 100).toFixed(1)}%`);
console.log('\nType:');
for (const [label, count] of tally('type')) console.log(`  ${label.padEnd(12)} ${String(count).padStart(4)}  ${((count / questions.length) * 100).toFixed(1)}%`);
console.log('\nDistinct concepts:', new Set(questions.map((q) => q.concept)).size);
console.log('Payloads are valid CatalogImportDTO objects.');
