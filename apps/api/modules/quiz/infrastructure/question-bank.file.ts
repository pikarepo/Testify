import type {
  CategorySnapshot,
  IQuestionRepository,
  QuestionFilter,
  QuestionSnapshot,
} from 'app-domain';
import { QuestionBankSchema, type BankCategory, type BankQuestion, type QuestionBank } from 'app-shared';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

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

  const parsed = QuestionBankSchema.safeParse({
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

export class FileQuestionRepository implements IQuestionRepository {
  async listCategories(): Promise<CategorySnapshot[]> {
    return [...loadQuestionBank().categories].sort((a, b) => a.sortOrder - b.sortOrder);
  }

  async listQuestions(filter?: QuestionFilter): Promise<QuestionSnapshot[]> {
    const categoryIds = filter?.categoryIds ? new Set(filter.categoryIds) : null;
    const difficulties = filter?.difficulties ? new Set(filter.difficulties) : null;
    return loadQuestionBank().questions.filter(
      (question) =>
        (!categoryIds || categoryIds.has(question.categoryId)) &&
        (!difficulties || difficulties.has(question.difficulty)),
    );
  }

  async findByIds(ids: string[]): Promise<QuestionSnapshot[]> {
    const wanted = new Set(ids);
    return loadQuestionBank().questions.filter((question) => wanted.has(question.id));
  }
}
