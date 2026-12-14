import type { CatalogQuestion, Id } from 'app-shared';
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

/** Columns the shared WHERE clause may compare. */
type FilterColumn =
  'subject_id' | 'chapter_id' | 'topic_id' | 'question_kind' | 'type' | 'difficulty';

/** Builds the shared WHERE clause; every fragment is a fixed SQL string. */
function questionFilter(scope: QuestionListScope): QuestionFilter {
  const clauses: string[] = [];
  const params: unknown[] = [];
  const eq = (column: FilterColumn, value: unknown) => {
    params.push(value);
    clauses.push(`${column} = $${params.length}`);
  };
  const any = (column: FilterColumn, values: unknown[], cast: 'uuid' | 'text') => {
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
  const params = [...filter.params];
  const clauses: string[] = [];
  if (limit !== Number.MAX_SAFE_INTEGER) {
    params.push(limit);
    clauses.push(`limit $${params.length}`);
  }
  if (offset > 0) {
    params.push(offset);
    clauses.push(`offset $${params.length}`);
  }
  const rows = await query<QuestionPageRow>(
    `select ${QUESTION_COLUMNS}${includeTotal ? ', count(*) over() as __total' : ''}
       from public.questions ${filter.where}
      order by position asc, id asc
      ${clauses.join(' ')}`,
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

    const includeTotal = Boolean(scope.includeTotal);
    const requestedLimit = scope.limit ?? Number.MAX_SAFE_INTEGER;

    // A modern schema filters and counts in SQL, so one round trip returns the
    // whole page. `count(*) over()` gives the total without a second query.
    if (!inMemoryOnlyFilter) {
      const { rows, count } = await fetchQuestionPage(filter, offset, requestedLimit, includeTotal);
      const items = rows.map(toQuestion);
      if (!includeTotal) return items;
      return { items, total: count ?? items.length, limit: scope.limit ?? items.length, offset };
    }

    // Legacy schema without the filter columns: filter rows as they arrive.
    const PAGE_SIZE = 500;
    const items: CatalogQuestion[] = [];
    let total = 0;
    let pageOffset = offset;
    while (items.length < requestedLimit) {
      const pageLimit = Math.min(PAGE_SIZE, requestedLimit - items.length);
      const { rows, count } = await fetchQuestionPage(filter, pageOffset, pageLimit, includeTotal);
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
      if (count !== null) total = count;
      if (rows.length < pageLimit) break;
      if (total > 0 && offset + items.length >= total) break;
      pageOffset += pageLimit;
    }
    const limit = scope.limit ?? items.length;
    if (includeTotal) {
      return { items, total: total || items.length, limit, offset };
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
  subjectId?: Id;
  chapterId?: Id;
  topicId?: Id;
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

export async function countQuestionsFromRows(subjectId: Id): Promise<Map<string, number>> {
  const result = await listQuestions({ subjectId });
  const rows = Array.isArray(result) ? result : result.items;
  const counts = new Map<string, number>();
  for (const question of rows) {
    counts.set(question.topicId, (counts.get(question.topicId) ?? 0) + 1);
  }
  return counts;
}

export {
  countQuestionsBySubject,
  getQuestionStats,
  getQuestionStatsForSubjects,
} from './question-stats.repository';
export {
  createQuestion,
  createQuestions,
  deleteQuestion,
  findQuestion,
  updateQuestion,
} from './question-write.repository';
