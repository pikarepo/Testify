import type { CatalogQuestion } from 'app-shared';
import { execute, query } from '../../../../lib/db';
import {
  normalizeDifficultyMode,
  normalizeQuestionKind,
  normalizeQuestionKinds,
  type QuestionKindValue,
  questionKindFilterValues,
} from '../question-kind';
import {
  QUESTION_COLUMNS,
  type QuestionListScope,
  type QuestionRow,
  toQuestion,
} from './catalog-shared';
import {
  normalizeQuestionType,
  normalizeQuestionTypes,
  questionTypeFilterValues,
} from './question-types';

interface QuestionFilter {
  where: string;
  params: unknown[];
  empty: boolean;
}

interface QuestionPageRow extends QuestionRow {
  __total?: string | number;
}

/** Builds the shared WHERE clause; every fragment is a fixed SQL string. */
function questionFilter(scope: QuestionListScope): QuestionFilter {
  const clauses: string[] = [];
  const params: unknown[] = [];
  const eq = (column: string, value: unknown) => {
    params.push(value);
    clauses.push(`${column} = $${params.length}`);
  };
  const any = (column: string, values: unknown[], cast: 'uuid' | 'text') => {
    params.push(values);
    clauses.push(`${column} = any($${params.length}::${cast}[])`);
  };
  if (scope.subjectId) eq('subject_id', scope.subjectId);
  else if (scope.subjectIds !== undefined) {
    const ids = [...new Set(scope.subjectIds)];
    if (ids.length === 0) return { where: '', params: [], empty: true };
    any('subject_id', ids, 'uuid');
  }
  if (scope.chapterIds !== undefined) {
    const ids = [...new Set(scope.chapterIds)];
    if (ids.length === 0) return { where: '', params: [], empty: true };
    any('chapter_id', ids, 'uuid');
  }
  if (scope.chapterId) eq('chapter_id', scope.chapterId);
  if (scope.topicId) eq('topic_id', scope.topicId);
  const kinds = questionKindFilterValues(scope.questionKinds);
  if (kinds.length > 0) any('question_kind', kinds, 'text');
  const styles = questionTypeFilterValues(scope.types);
  if (styles.length > 0) any('type', styles, 'text');
  const mode = normalizeDifficultyMode(scope.difficultyMode);
  if (mode && mode !== 'mixed') eq('difficulty', mode);
  return {
    where: clauses.length > 0 ? `where ${clauses.join(' and ')}` : '',
    params,
    empty: false,
  };
}

async function fetchQuestionPage(
  filter: QuestionFilter,
  offset: number,
  limit: number,
  includeTotal: boolean,
): Promise<{ rows: QuestionPageRow[]; count: number | null }> {
  const params = [...filter.params, limit, offset];
  const rows = await query<QuestionPageRow>(
    `select ${QUESTION_COLUMNS}${includeTotal ? ', count(*) over() as __total' : ''}
       from public.questions ${filter.where}
      order by position asc, id asc
      limit $${params.length - 1} offset $${params.length}`,
    params,
    'Could not load questions.',
  );
  const total = includeTotal && rows[0]?.__total !== undefined ? Number(rows[0].__total) : null;
  return { rows, count: total };
}

export async function listQuestions(
  scope: QuestionListScope = {},
): Promise<
  CatalogQuestion[] | { items: CatalogQuestion[]; total: number; limit: number; offset: number }
> {
  try {
    const offset = scope.offset ?? 0;
    const allowedKinds = normalizeQuestionKinds(scope.questionKinds);
    const allowedTypes = normalizeQuestionTypes(scope.types);
    // Only a legacy schema without these columns forces in-memory filtering;
    // here the columns always exist, but the guard keeps the total honest.
    const inMemoryOnlyFilter =
      (allowedKinds.length > 0 && questionKindFilterValues(scope.questionKinds).length === 0) ||
      (allowedTypes.length > 0 && questionTypeFilterValues(scope.types).length === 0);
    const filter = questionFilter(scope);
    if (filter.empty) {
      return scope.includeTotal ? { items: [], total: 0, limit: scope.limit ?? 0, offset } : [];
    }

    // Page in 500-row windows, including when an explicit limit is supplied.
    const PAGE_SIZE = 500;
    const requestedLimit = scope.limit ?? Number.MAX_SAFE_INTEGER;
    const items: CatalogQuestion[] = [];
    let total = 0;
    let pageOffset = offset;
    while (items.length < requestedLimit) {
      const pageLimit = Math.min(PAGE_SIZE, requestedLimit - items.length);
      const { rows, count } = await fetchQuestionPage(
        filter,
        pageOffset,
        pageLimit,
        Boolean(scope.includeTotal),
      );
      const mapped = rows.map(toQuestion).filter((question) => {
        const kind = (question as { questionKind?: QuestionKindValue }).questionKind;
        const style = normalizeQuestionType(question.type);
        return (
          (allowedKinds.length === 0 ||
            allowedKinds.some((item) => item === normalizeQuestionKind(kind))) &&
          (allowedTypes.length === 0 || (style !== null && allowedTypes.includes(style)))
        );
      });
      items.push(...mapped);
      if (count !== null && !inMemoryOnlyFilter) total = count;
      if (rows.length < pageLimit) break;
      if (scope.includeTotal && total > 0 && offset + items.length >= total) break;
      pageOffset += pageLimit;
    }
    const limit = scope.limit ?? items.length;
    if (scope.includeTotal) {
      const effectiveTotal = inMemoryOnlyFilter ? items.length : total || items.length;
      return { items, total: effectiveTotal, limit, offset };
    }
    return items;
  } catch (error) {
    console.warn(
      '[catalog] could not read questions:',
      error instanceof Error ? error.message : error,
    );
    if (scope.includeTotal) {
      return { items: [], total: 0, limit: scope.limit ?? 0, offset: scope.offset ?? 0 };
    }
    return [];
  }
}

export async function deleteQuestions(scope: {
  subjectId?: string;
  chapterId?: string;
  topicId?: string;
}): Promise<number> {
  const clauses: string[] = [];
  const params: unknown[] = [];
  const eq = (column: string, value: string) => {
    params.push(value);
    clauses.push(`${column} = $${params.length}`);
  };
  if (scope.subjectId) eq('subject_id', scope.subjectId);
  if (scope.chapterId) eq('chapter_id', scope.chapterId);
  if (scope.topicId) eq('topic_id', scope.topicId);
  const where = clauses.length > 0 ? `where ${clauses.join(' and ')}` : '';
  return execute(`delete from public.questions ${where}`, params, 'Could not delete questions.');
}

export async function countQuestionsFromRows(subjectId: string): Promise<Map<string, number>> {
  const result = await listQuestions({ subjectId });
  const rows = Array.isArray(result) ? result : result.items;
  const counts = new Map<string, number>();
  for (const question of rows) {
    counts.set(question.topicId, (counts.get(question.topicId) ?? 0) + 1);
  }
  return counts;
}

export { countQuestionsBySubject, getQuestionStats } from './question-stats.repository';
export {
  createQuestion,
  createQuestions,
  deleteQuestion,
  findQuestion,
  updateQuestion,
} from './question-write.repository';
