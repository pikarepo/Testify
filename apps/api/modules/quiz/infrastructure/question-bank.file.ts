import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  CategorySnapshot,
  IQuestionRepository,
  QuestionFilter,
  QuestionSnapshot,
} from 'app-domain';
import { filterQuestionPool, normalizeQuestionKind } from 'app-domain';
import type { BankCategory, BankQuestion, Id, QuestionBank } from 'app-shared';
import { questionBankDto } from 'app-shared';

const BANK_DIR = join(import.meta.dir, '../../../data/question-bank');
const SUBJECT = 'Applied Physics – Electricity & Semiconductors';

/**
 * The live catalog lives in Supabase; the file bank is only a legacy fallback.
 * Keep the legacy label but degrade to an empty bank when the files are absent
 * so analytics and blueprint routes stay healthy.
 */
const EMPTY_BANK = {
  version: '1.0.0',
  subject: SUBJECT,
  totalQuestions: 0,
  categories: [],
  questions: [],
} as QuestionBank;

let cached: QuestionBank | null = null;

export function loadQuestionBank(): QuestionBank {
  if (cached) return cached;
  if (!existsSync(join(BANK_DIR, 'categories.json'))) {
    cached = EMPTY_BANK;
    return cached;
  }

  const categories = JSON.parse(
    readFileSync(join(BANK_DIR, 'categories.json'), 'utf8'),
  ) as BankCategory[];

  const partFiles = readdirSync(BANK_DIR)
    .filter((file) => /^questions-\d+\.json$/.test(file))
    .sort();
  if (partFiles.length === 0) {
    throw new Error(`No question parts found in ${BANK_DIR}.`);
  }

  const questions = partFiles.flatMap(
    (file) => JSON.parse(readFileSync(join(BANK_DIR, file), 'utf8')) as BankQuestion[],
  );

  const parsed = questionBankDto.safeParse({
    version: '1.0.0',
    subject: SUBJECT,
    totalQuestions: questions.length,
    categories,
    questions,
  });
  if (!parsed.success) {
    throw new Error(`Invalid question bank at ${BANK_DIR}: ${parsed.error.message}`);
  }

  cached = parsed.data;
  return cached;
}

/** Legacy bank rows predate answer formats; normalise them on the way out. */
function toSnapshot(question: BankQuestion & { questionKind?: unknown }): QuestionSnapshot {
  return {
    id: question.id,
    categoryId: question.categoryId,
    concept: question.concept,
    difficulty: question.difficulty,
    type: question.type,
    questionKind: normalizeQuestionKind(question.questionKind ?? 'mcq'),
    expectedAnswer: (question as { expectedAnswer?: string | null }).expectedAnswer ?? null,
    answerHint: (question as { answerHint?: string | null }).answerHint ?? null,
    prompt: question.prompt,
    options: [...question.options],
    correctOption: question.correctOption ?? -1,
  };
}

export class FileQuestionRepository implements IQuestionRepository {
  async listCategories(): Promise<CategorySnapshot[]> {
    return [...loadQuestionBank().categories].sort((a, b) => a.sortOrder - b.sortOrder);
  }

  async listQuestions(filter?: QuestionFilter): Promise<QuestionSnapshot[]> {
    const categoryIds = filter?.categoryIds ? new Set(filter.categoryIds) : null;
    const snapshots = loadQuestionBank().questions.map(toSnapshot);
    const byScope = categoryIds
      ? snapshots.filter((question) => categoryIds.has(question.categoryId))
      : snapshots;
    // One shared helper keeps kind spellings and difficulty modes consistent
    // with in-memory practice selection.
    return filterQuestionPool(byScope, {
      questionKinds: filter?.questionKinds,
      types: filter?.types,
      difficulties: filter?.difficulties,
      difficultyMode: filter?.difficultyMode,
    });
  }

  async findByIds(ids: Id[]): Promise<QuestionSnapshot[]> {
    const wanted = new Set(ids);
    return loadQuestionBank()
      .questions.filter((question) => wanted.has(question.id))
      .map(toSnapshot);
  }
}
