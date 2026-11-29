import type { Difficulty, IResponseRepository, ResponseFact } from 'app-domain';
import { fetchAllPages } from '../../../lib/pagination';
import { failOnDbError } from '../../../lib/supabase-errors';
import { getSupabaseAdmin } from '../../../lib/supabase';

interface ResponseFactRow {
  attempt_id: string;
  student_id: string;
  question_id: string;
  category_id: string;
  concept: string;
  difficulty: Difficulty;
  is_correct: boolean;
  time_spent_seconds: number;
  submitted_at: string;
}

const COLUMNS =
  'attempt_id, student_id, question_id, category_id, concept, difficulty, is_correct, time_spent_seconds, submitted_at';

function toFact(row: ResponseFactRow): ResponseFact {
  return {
    attemptId: row.attempt_id,
    studentId: row.student_id,
    questionId: row.question_id,
    categoryId: row.category_id,
    concept: row.concept,
    difficulty: row.difficulty,
    isCorrect: row.is_correct,
    timeSpentSeconds: row.time_spent_seconds,
    submittedAt: row.submitted_at,
  };
}

export class ResponseRepository implements IResponseRepository {
  async listByStudent(studentId: string): Promise<ResponseFact[]> {
    const rows = await fetchAllPages<ResponseFactRow>(async (offset, limit) => {
      const { data, error } = await getSupabaseAdmin()
        .from('attempt_responses')
        .select(COLUMNS)
        .eq('student_id', studentId)
        .order('submitted_at', { ascending: false })
        .range(offset, offset + limit - 1)
        .returns<ResponseFactRow[]>();
      failOnDbError(error, 'Could not load student responses.');
      return data ?? [];
    });
    return rows.map(toFact);
  }

  async listAll(): Promise<ResponseFact[]> {
    const rows = await fetchAllPages<ResponseFactRow>(async (offset, limit) => {
      const { data, error } = await getSupabaseAdmin()
        .from('attempt_responses')
        .select(COLUMNS)
        .order('submitted_at', { ascending: false })
        .range(offset, offset + limit - 1)
        .returns<ResponseFactRow[]>();
      failOnDbError(error, 'Could not load responses.');
      return data ?? [];
    });
    return rows.map(toFact);
  }
}
