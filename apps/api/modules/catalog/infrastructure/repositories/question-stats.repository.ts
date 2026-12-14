import type { Id } from 'app-shared';
import { query } from '../../../../lib/db';
import { normalizeQuestionKind } from '../question-kind';
import type { CatalogQuestionStatRow } from './catalog-shared';

interface StatsRow {
  topic_id: string;
  difficulty: string;
  type: string;
  question_kind?: string | null;
  question_count: number | string;
}

function toStatRow(row: StatsRow): CatalogQuestionStatRow {
  return {
    topicId: row.topic_id,
    difficulty: row.difficulty,
    type: row.type,
    // The statistics predate question_kind; absent values are legacy MCQs.
    questionKind: normalizeQuestionKind(row.question_kind),
    count: Number(row.question_count),
  };
}

/** Grouped bank statistics in one SQL call; null when the RPC is not deployed. */
export async function getQuestionStats(subjectId: Id): Promise<CatalogQuestionStatRow[] | null> {
  try {
    const rows = await query<StatsRow>(
      'select * from public.catalog_question_stats($1::uuid)',
      [subjectId],
      'Could not load bank statistics.',
    );
    return rows.map(toStatRow);
  } catch (error) {
    console.warn(
      '[catalog] question-stats RPC unavailable:',
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

/**
 * Grouped statistics for every subject in one round trip. The aggregation runs
 * in PostgreSQL, so the bank-size answer never depends on how many subjects
 * exist. Null means the statistics columns are missing (pre-0018 schema).
 */
export async function getQuestionStatsForSubjects(
  subjectIds: readonly string[],
): Promise<CatalogQuestionStatRow[] | null> {
  const ids = [...new Set(subjectIds)];
  if (ids.length === 0) return [];
  try {
    const rows = await query<StatsRow>(
      `select q.topic_id, q.difficulty, q.type, q.question_kind,
              count(*)::bigint as question_count
         from public.questions q
        where q.subject_id = any($1::uuid[])
        group by q.topic_id, q.difficulty, q.type, q.question_kind`,
      [ids],
      'Could not load bank statistics.',
    );
    return rows.map(toStatRow);
  } catch (error) {
    console.warn(
      '[catalog] grouped question stats unavailable:',
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

/** Exact per-topic counts from SQL; null when the RPC is not deployed yet. */
export async function countQuestionsBySubject(subjectId: Id): Promise<Map<string, number> | null> {
  try {
    const rows = await query<{ topic_id: string; question_count: number | string }>(
      'select * from public.catalog_question_counts($1::uuid)',
      [subjectId],
      'Could not count questions.',
    );
    return new Map(rows.map((row) => [row.topic_id, Number(row.question_count)]));
  } catch (error) {
    console.warn(
      '[catalog] question-count RPC unavailable, using paged rows:',
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}
