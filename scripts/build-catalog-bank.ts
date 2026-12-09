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

const SOURCE_DIR = join(
  import.meta.dir,
  process.env.BANK_SOURCE_DIR ?? 'catalog-source/applied-physics',
);
const OUT_DIR = join(import.meta.dir, process.env.BANK_OUT_DIR ?? '../data/catalog/bank_1');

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
  correctOption: number;
}

/** chapter title -> topic title -> questions. Multiple files may append to one topic. */
type QuestionBank = Map<string, Map<string, Authored[]>>;

const topicKey = (chapter: string, topic: string) => `${chapter}\u0000${topic}`;

const CANONICAL_CHAPTERS = new Set(targets.chapters.map((chapter) => chapter.title));
const CANONICAL_TOPICS = new Set(
  targets.chapters.flatMap((chapter) =>
    chapter.topics.map((topic) => topicKey(chapter.title, topic.title)),
  ),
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

    for (const [index, raw] of lines.entries()) {
      const lineNo = index + 1;
      const line = raw.replace(/\r$/, '');
      if (line.trim() === '' || line.startsWith('#')) continue;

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
        continue;
      }

      if (cells[0] === '@topic') {
        if (!chapterTitle) {
          fail(file, lineNo, 'topic before any chapter');
          continue;
        }
        const title = cells[1] ?? '';
        const weight = Number(cells[2] ?? '');
        if (title.length < 2 || title.length > 160) {
          fail(file, lineNo, `topic title must be 2-160 chars, got "${title}"`);
        }
        if (!Number.isFinite(weight) || weight < 0 || weight > 100) {
          fail(file, lineNo, `topic weight must be 0-100, got "${cells[2]}"`);
        }
        if (!CANONICAL_TOPICS.has(topicKey(chapterTitle, title))) {
          fail(
            file,
            lineNo,
            `unknown topic "${title}" in chapter "${chapterTitle}" (must match targets.json exactly)`,
          );
        }
        topicTitle = title;
        continue;
      }

      if (!chapterTitle || !topicTitle) {
        fail(file, lineNo, 'question before chapter/topic header');
        continue;
      }
      if (cells.length !== 9) {
        fail(file, lineNo, `expected 9 tab-separated fields, got ${cells.length}`);
        continue;
      }

      const [prompt, optA, optB, optC, optD, correctIndex, concept, difficulty, type] = cells as [
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
      ];

      if (prompt.length < 10 || prompt.length > 600) {
        fail(file, lineNo, `prompt must be 10-600 chars, got ${prompt.length}`);
      }
      if (concept.length > 120) fail(file, lineNo, 'concept exceeds 120 chars');
      for (const option of [optA, optB, optC, optD]) {
        if (option.length < 1 || option.length > 200) {
          fail(file, lineNo, `option must be 1-200 chars, got "${option}"`);
        }
      }
      if (new Set([optA, optB, optC, optD]).size !== 4) {
        fail(file, lineNo, 'duplicate option text');
      }
      for (const option of [optA, optB, optC, optD]) {
        if (/^(all|none) of the above$/i.test(option)) {
          fail(file, lineNo, `avoid "${option}" as an option`);
        }
      }
      if (!(difficulty in DIFFICULTY)) fail(file, lineNo, `bad difficulty code "${difficulty}"`);
      if (!(type in TYPES)) fail(file, lineNo, `bad type code "${type}"`);

      const correctIdx = Number(correctIndex);
      if (!Number.isInteger(correctIdx) || correctIdx < 0 || correctIdx > 3) {
        fail(file, lineNo, `bad correct option index "${correctIndex}"`);
      }

      const key = prompt.toLowerCase();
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
        options: [optA, optB, optC, optD],
        concept,
        difficulty: difficulty as DifficultyCode,
        type: type as TypeCode,
        correctOption: correctIdx,
      });
      chapterTopics.set(topicTitle, questions);
      bank.set(chapterTitle, chapterTopics);
    }
  }

  return bank;
}

function buildPayload(bank: QuestionBank, keep?: (questionIndex: number) => boolean) {
  const semesterDefault = {
    code: 'fall-2026',
    name: 'Fall 2026',
  };
  const classDefault = {
    code: 'bs-cs-1a',
    name: 'BS CS 1A',
  };
  return {
    subject: {
      slug: targets.subject.replace(/[^a-z0-9-]+/g, '-'),
      name: targets.subject,
      description: 'Ideology and Constitution of Pakistan Final Term Quiz',
    },
    chapters: targets.chapters.map((chapter, chapterIndex) => ({
      title: chapter.title,
      description: '',
      position: chapterIndex,
      weightPercent: chapter.weight,
      topics: chapter.topics.map((topic, topicIndex) => {
        const questions = bank.get(chapter.title)?.get(topic.title) ?? [];
        const selected = keep
          ? questions.filter((_, questionIndex) => keep(questionIndex))
          : questions;
        return {
          title: topic.title,
          description: '',
          position: topicIndex,
          weightPercent: topic.weight,
          questions: selected.map((question, questionIndex) => {
            const doShuffle = process.env.BANK_SHUFFLE !== '0';
            let options: string[];
            let correctOption: number;
            if (doShuffle) {
              ({ options, correctOption } = shuffleOptions(
                question.prompt,
                question.options[0] as string,
                question.options.slice(1),
              ));
            } else {
              options = question.options;
              correctOption = question.correctOption;
            }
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
    midterm: { code: 'mid-1', name: 'Mid 1', position: 0, isActive: true },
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
    (sum, chapter) =>
      sum + chapter.topics.reduce((inner, topic) => inner + topic.questions.length, 0),
    0,
  );
}

const full = buildPayload(sources);
const parsed = CatalogImportDTOSchema.safeParse(full);
if (!parsed.success) {
  console.error('Built payload failed CatalogImportDTOSchema:');
  for (const issue of parsed.error.issues)
    console.error(` - ${issue.path.join('.')}: ${issue.message}`);
  process.exit(1);
}

mkdirSync(OUT_DIR, { recursive: true });
const write = (name: string, payload: unknown) => {
  writeFileSync(join(OUT_DIR, name), `${JSON.stringify(payload, null, 2)}\n`);
  return name;
};

write('bank_1.json', full);

const questions = full.chapters.flatMap((chapter) =>
  chapter.topics.flatMap((topic) =>
    topic.questions.map((question) => ({ chapter: chapter.title, ...question })),
  ),
);

const tally = (key: 'difficulty' | 'type') => {
  const counts = new Map<string, number>();
  for (const question of questions) counts.set(question[key], (counts.get(question[key]) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
};

console.log(`Built bank_1.json in ${OUT_DIR} (${questions.length} questions)`);
console.log(
  `Subject: ${full.subject.name} | chapters: ${full.chapters.length} | topics: ${full.chapters.reduce((s, c) => s + c.topics.length, 0)}`,
);
console.log('\nChapter distribution:');
for (const chapter of full.chapters) {
  const count = chapter.topics.reduce((sum, topic) => sum + topic.questions.length, 0);
  console.log(
    `  ${String(count).padStart(4)}  ${String(chapter.weightPercent).padStart(5)}%  ${chapter.title}`,
  );
}
console.log('\nDifficulty:');
for (const [label, count] of tally('difficulty'))
  console.log(
    `  ${label.padEnd(10)} ${String(count).padStart(4)}  ${((count / questions.length) * 100).toFixed(1)}%`,
  );
console.log('\nPayload is a valid CatalogImportDTO object.');
