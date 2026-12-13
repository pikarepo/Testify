/**
 * Agent-side TSV -> JSON builder.
 *
 * This is the original `scripts/build-catalog-bank.ts` moved to the agent side
 * and split into a reusable library plus a thin CLI:
 *
 *   - `buildCatalogBank(files, targets, options)` is pure (no fs, no env, no
 *     `process.exit`) so agents can call it per job.
 *   - `runCliMain({ baseDir })` keeps the historical standalone workflow
 *     (`bun scripts/build-catalog-bank.ts`) working.
 *
 * Source format (tab separated, one question per line):
 *   @chapter<TAB>Atomic Structure and Material Properties<TAB>33.33
 *   @topic<TAB>Atomic Structure Basics<TAB>6.57
 *   prompt<TAB>Correct option<TAB>Wrong 1<TAB>Wrong 2<TAB>Wrong 3<TAB>concept<TAB>E|M|D<TAB>C|S|A|N
 *
 * The payload is only a *proposal*: the Main Server's `agent-bridge` re-verifies
 * every field against `catalogImportDto` and its own semantic checks
 * before anything is imported.
 *
 * Preserved quirk: with shuffle enabled (the default) the first authored option
 * column is treated as the correct answer text and `correctOption` is
 * recomputed from the deterministic shuffle. The authored index column is only
 * used when shuffling is disabled. Do not "fix" this silently: existing TSV
 * sources rely on it.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { catalogImportDto } from '../../../packages/shared/request-dtos/catalog';

export const DIFFICULTY = { E: 'easy', M: 'moderate', D: 'difficult' } as const;
export const TYPES = { C: 'conceptual', S: 'scenario', A: 'application', N: 'analytical' } as const;

export type DifficultyCode = keyof typeof DIFFICULTY;
export type TypeCode = keyof typeof TYPES;

export interface BuilderTargets {
  subject: string;
  totalQuestions?: number;
  chapters: {
    title: string;
    weight: number;
    topics: { title: string; weight: number; target?: number }[];
  }[];
}

export interface SourceFile {
  /** Display name used in error messages, e.g. `chapter-1.tsv`. */
  name: string;
  text: string;
}

export interface BuildOptions {
  subjectDescription?: string;
  /** Deterministic option shuffle; defaults to true like the original script. */
  shuffle?: boolean;
  semester?: { code: string; name: string; startsOn?: string; endsOn?: string };
  class?: { code: string; name: string };
  midterm?: { code: string; name: string; position?: number; isActive?: boolean } | null;
}

export interface Authored {
  prompt: string;
  options: string[];
  concept: string;
  difficulty: DifficultyCode;
  type: TypeCode;
  correctOption: number;
}

/** chapter title -> topic title -> questions. Multiple files may append to one topic. */
export type QuestionBank = Map<string, Map<string, Authored[]>>;

export interface BuildResult {
  ok: boolean;
  errors: string[];
  payload?: Record<string, unknown>;
  questionCount: number;
}

const topicKey = (chapter: string, topic: string) => `${chapter}\u0000${topic}`;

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
export function shuffleOptions(prompt: string, correct: string, wrong: string[]) {
  const options = [correct, ...wrong];
  const random = rng(hash(prompt));
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [options[i], options[j]] = [options[j] as string, options[i] as string];
  }
  return { options, correctOption: options.indexOf(correct) };
}

export function parseSources(
  files: SourceFile[],
  targets: BuilderTargets,
): { bank: QuestionBank; errors: string[] } {
  const errors: string[] = [];
  const fail = (file: string, line: number, message: string) => {
    errors.push(`${file}:${line} ${message}`);
  };

  const canonicalChapters = new Set(targets.chapters.map((chapter) => chapter.title));
  const canonicalTopics = new Set(
    targets.chapters.flatMap((chapter) =>
      chapter.topics.map((topic) => topicKey(chapter.title, topic.title)),
    ),
  );

  const bank: QuestionBank = new Map();
  const seenPrompts = new Map<string, string>();

  for (const file of files) {
    const lines = file.text.split('\n');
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
          fail(file.name, lineNo, `chapter title must be 2-160 chars, got "${title}"`);
        }
        if (!Number.isFinite(weight) || weight < 0 || weight > 100) {
          fail(file.name, lineNo, `chapter weight must be 0-100, got "${cells[2]}"`);
        }
        if (!canonicalChapters.has(title)) {
          fail(
            file.name,
            lineNo,
            `unknown chapter title "${title}" (must match targets.json exactly)`,
          );
        }
        chapterTitle = title;
        topicTitle = undefined;
        continue;
      }

      if (cells[0] === '@topic') {
        if (!chapterTitle) {
          fail(file.name, lineNo, 'topic before any chapter');
          continue;
        }
        const title = cells[1] ?? '';
        const weight = Number(cells[2] ?? '');
        if (title.length < 2 || title.length > 160) {
          fail(file.name, lineNo, `topic title must be 2-160 chars, got "${title}"`);
        }
        if (!Number.isFinite(weight) || weight < 0 || weight > 100) {
          fail(file.name, lineNo, `topic weight must be 0-100, got "${cells[2]}"`);
        }
        if (!canonicalTopics.has(topicKey(chapterTitle, title))) {
          fail(
            file.name,
            lineNo,
            `unknown topic "${title}" in chapter "${chapterTitle}" (must match targets.json exactly)`,
          );
        }
        topicTitle = title;
        continue;
      }

      if (!chapterTitle || !topicTitle) {
        fail(file.name, lineNo, 'question before chapter/topic header');
        continue;
      }
      if (cells.length !== 9) {
        fail(file.name, lineNo, `expected 9 tab-separated fields, got ${cells.length}`);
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
        fail(file.name, lineNo, `prompt must be 10-600 chars, got ${prompt.length}`);
      }
      if (concept.length > 120) fail(file.name, lineNo, 'concept exceeds 120 chars');
      for (const option of [optA, optB, optC, optD]) {
        if (option.length < 1 || option.length > 200) {
          fail(file.name, lineNo, `option must be 1-200 chars, got "${option}"`);
        }
      }
      if (new Set([optA, optB, optC, optD]).size !== 4) {
        fail(file.name, lineNo, 'duplicate option text');
      }
      for (const option of [optA, optB, optC, optD]) {
        if (/^(all|none) of the above$/i.test(option)) {
          fail(file.name, lineNo, `avoid "${option}" as an option`);
        }
      }
      if (!(difficulty in DIFFICULTY)) {
        fail(file.name, lineNo, `bad difficulty code "${difficulty}"`);
      }
      if (!(type in TYPES)) fail(file.name, lineNo, `bad type code "${type}"`);

      const correctIdx = Number(correctIndex);
      if (!Number.isInteger(correctIdx) || correctIdx < 0 || correctIdx > 3) {
        fail(file.name, lineNo, `bad correct option index "${correctIndex}"`);
      }

      const key = prompt.toLowerCase();
      const previous = seenPrompts.get(key);
      if (previous) {
        fail(file.name, lineNo, `duplicate prompt (also ${previous}): "${prompt.slice(0, 60)}"`);
      } else {
        seenPrompts.set(key, `${file.name}:${lineNo}`);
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

  return { bank, errors };
}

export function countQuestions(payload: {
  chapters: { topics: { questions: unknown[] }[] }[];
}): number {
  return payload.chapters.reduce(
    (sum, chapter) =>
      sum + chapter.topics.reduce((inner, topic) => inner + topic.questions.length, 0),
    0,
  );
}

export function buildPayload(
  bank: QuestionBank,
  targets: BuilderTargets,
  options: BuildOptions = {},
): Record<string, unknown> {
  const shuffle = options.shuffle !== false;
  const payload: Record<string, unknown> = {
    subject: {
      slug: targets.subject.replace(/[^a-z0-9-]+/g, '-'),
      name: targets.subject,
      description: options.subjectDescription ?? '',
    },
    chapters: targets.chapters.map((chapter, chapterIndex) => ({
      title: chapter.title,
      description: '',
      position: chapterIndex,
      weightPercent: chapter.weight,
      topics: chapter.topics.map((topic, topicIndex) => {
        const questions = bank.get(chapter.title)?.get(topic.title) ?? [];
        return {
          title: topic.title,
          description: '',
          position: topicIndex,
          weightPercent: topic.weight,
          questions: questions.map((question, questionIndex) => {
            let optionsList: string[];
            let correctOption: number;
            if (shuffle) {
              ({ options: optionsList, correctOption } = shuffleOptions(
                question.prompt,
                question.options[0] as string,
                question.options.slice(1),
              ));
            } else {
              optionsList = question.options;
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
              options: optionsList,
              correctOption,
              position: questionIndex,
            };
          }),
        };
      }),
    })),
  };

  if (options.semester) payload.semester = options.semester;
  if (options.class) payload.class = options.class;
  if (options.midterm !== undefined && options.midterm !== null) {
    payload.midterm = {
      code: options.midterm.code,
      name: options.midterm.name,
      position: options.midterm.position ?? 0,
      isActive: options.midterm.isActive ?? true,
    };
  }

  return payload;
}

/** Parse + build + validate in one call. Never throws on bad agent input. */
export function buildCatalogBank(
  files: SourceFile[],
  targets: BuilderTargets,
  options: BuildOptions = {},
): BuildResult {
  const { bank, errors } = parseSources(files, targets);
  if (errors.length > 0) return { ok: false, errors, questionCount: 0 };

  const payload = buildPayload(bank, targets, options);
  const parsed = catalogImportDto.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map(
        (issue) => `${issue.path.join('.') || 'payload'}: ${issue.message}`,
      ),
      questionCount: countQuestions(
        payload as { chapters: { topics: { questions: unknown[] }[] }[] },
      ),
    };
  }

  return {
    ok: true,
    errors: [],
    payload: parsed.data as unknown as Record<string, unknown>,
    questionCount: countQuestions(
      parsed.data as unknown as { chapters: { topics: { questions: unknown[] }[] }[] },
    ),
  };
}

export interface CliOptions {
  /** Directory the CLI resolves its relative defaults against (usually `scripts/`). */
  baseDir: string;
  env?: Record<string, string | undefined>;
  log?: (line: string) => void;
  warn?: (line: string) => void;
}

/**
 * Historical standalone workflow: reads TSV sources, validates, writes
 * `bank_1.json` and prints the chapter/difficulty summary. Returns the exit
 * code instead of calling `process.exit` so the shim stays testable.
 */
export function runCliMain(options: CliOptions): number {
  const env = options.env ?? process.env;
  const log = options.log ?? ((line: string) => console.log(line));
  const warn = options.warn ?? ((line: string) => console.error(line));

  const sourceDir = join(options.baseDir, env.BANK_SOURCE_DIR ?? 'catalog-source/applied-physics');
  const outDir = join(options.baseDir, env.BANK_OUT_DIR ?? '../data/catalog/bank_1');

  let targets: BuilderTargets;
  let files: SourceFile[];
  try {
    targets = JSON.parse(readFileSync(join(sourceDir, 'targets.json'), 'utf8')) as BuilderTargets;
    files = readdirSync(sourceDir)
      .filter((file) => file.endsWith('.tsv'))
      .sort()
      .map((name) => ({ name, text: readFileSync(join(sourceDir, name), 'utf8') }));
  } catch (error) {
    warn(
      `Could not read sources from ${sourceDir}: ${error instanceof Error ? error.message : String(error)}`,
    );
    return 1;
  }

  if (files.length === 0) {
    warn(`No .tsv sources found in ${sourceDir}`);
    return 1;
  }

  const built = buildCatalogBank(files, targets, {
    shuffle: env.BANK_SHUFFLE !== '0',
    // The original script hardcoded this description for its one subject.
    subjectDescription: 'Ideology and Constitution of Pakistan Final Term Quiz',
    semester: { code: 'fall-2026', name: 'Fall 2026' },
    class: { code: 'bs-cs-1a', name: 'BS CS 1A' },
    midterm: { code: 'mid-1', name: 'Mid 1', position: 0, isActive: true },
  });

  if (!built.ok) {
    warn(`Source validation failed (${built.errors.length} issue(s)):`);
    for (const error of built.errors.slice(0, 60)) warn(` - ${error}`);
    if (built.errors.length > 60) warn(` ... and ${built.errors.length - 60} more`);
    return 1;
  }

  const payload = built.payload as {
    subject: { name: string };
    chapters: {
      title: string;
      weightPercent: number;
      topics: {
        questions: { difficulty: string; type: string; prompt: string; concept: string }[];
      }[];
    }[];
  };

  try {
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, 'bank_1.json'), `${JSON.stringify(payload, null, 2)}\n`);
  } catch (error) {
    warn(`Could not write ${outDir}: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }

  const questions = payload.chapters.flatMap((chapter) =>
    chapter.topics.flatMap((topic) =>
      topic.questions.map((question) => ({ chapter: chapter.title, ...question })),
    ),
  );

  const tally = (key: 'difficulty' | 'type') => {
    const counts = new Map<string, number>();
    for (const question of questions)
      counts.set(question[key], (counts.get(question[key]) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  };

  log(`Built bank_1.json in ${outDir} (${questions.length} questions)`);
  log(
    `Subject: ${payload.subject.name} | chapters: ${payload.chapters.length} | topics: ${payload.chapters.reduce((s, c) => s + c.topics.length, 0)}`,
  );
  log('\nChapter distribution:');
  for (const chapter of payload.chapters) {
    const count = chapter.topics.reduce((sum, topic) => sum + topic.questions.length, 0);
    log(
      `  ${String(count).padStart(4)}  ${String(chapter.weightPercent).padStart(5)}%  ${chapter.title}`,
    );
  }
  log('\nDifficulty:');
  for (const [label, count] of tally('difficulty')) {
    log(
      `  ${label.padEnd(10)} ${String(count).padStart(4)}  ${((count / questions.length) * 100).toFixed(1)}%`,
    );
  }
  log('\nPayload is a valid catalogImportType object.');
  return 0;
}
