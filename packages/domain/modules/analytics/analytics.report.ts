import { Score } from '../../value-objects/score.vo';
import type { AttemptSummary } from '../attempt/attempt.types';
import type { ProfileSnapshot } from '../profile/profile.types';
import { QUESTION_KIND_LABELS, QUESTION_KINDS } from '../quiz/quiz.types';
import type { CategorySnapshot, Difficulty } from '../quiz/quiz.types';
import type {
  ClassOverview,
  ConceptStat,
  GapLevel,
  GroupStat,
  ResponseFact,
  StudentListItem,
  StudentReport,
} from './analytics.types';

function pct(correct: number, total: number): number {
  return Score.percentageOf(correct, total);
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function gapLevel(percentage: number, total: number): GapLevel {
  if (total === 0) return 'critical';
  if (percentage < 50) return 'critical';
  if (percentage < 60) return 'weak';
  if (percentage < 75) return 'developing';
  if (percentage < 90) return 'solid';
  return 'strong';
}

function categoryName(categoryById: Map<string, CategorySnapshot>, id: string): string {
  return categoryById.get(id)?.name ?? id;
}

/** Pending-review answers must not be scored as wrong in accuracy denominators. */
function gradedResponses(responses: ResponseFact[]): ResponseFact[] {
  return responses.filter((response) => response.gradingStatus !== 'pending_review');
}

function questionKindStats(responses: ResponseFact[]): GroupStat[] {
  const groups = new Map<string, GroupStat>();
  const labels = QUESTION_KIND_LABELS as Record<string, string>;
  for (const response of responses) {
    const key = response.questionKind ?? 'unknown';
    const entry =
      groups.get(key) ??
      ({
        key,
        label: labels[key] ?? (key === 'unknown' ? 'Unknown' : key),
        total: 0,
        correct: 0,
        percentage: 0,
      } satisfies GroupStat);
    entry.total += 1;
    if (response.isCorrect) entry.correct += 1;
    groups.set(key, entry);
  }

  const order = new Map<string, number>(
    QUESTION_KINDS.map((kind, index): [string, number] => [kind, index]),
  );
  return [...groups.values()]
    .map((entry) => ({ ...entry, percentage: pct(entry.correct, entry.total) }))
    .sort((a, b) => {
      const aOrder = order.get(a.key) ?? Number.MAX_SAFE_INTEGER;
      const bOrder = order.get(b.key) ?? Number.MAX_SAFE_INTEGER;
      return aOrder - bOrder || a.label.localeCompare(b.label) || a.key.localeCompare(b.key);
    });
}

function groupResponses(
  responses: ResponseFact[],
  keyOf: (response: ResponseFact) => string,
  labelOf: (response: ResponseFact) => string,
): GroupStat[] {
  const groups = new Map<string, GroupStat>();
  for (const response of responses) {
    const key = keyOf(response);
    const entry =
      groups.get(key) ??
      ({ key, label: labelOf(response), total: 0, correct: 0, percentage: 0 } satisfies GroupStat);
    entry.total += 1;
    if (response.isCorrect) entry.correct += 1;
    groups.set(key, entry);
  }
  return [...groups.values()]
    .map((entry) => ({ ...entry, percentage: pct(entry.correct, entry.total) }))
    .sort((a, b) => a.percentage - b.percentage || a.label.localeCompare(b.label));
}

function conceptStats(
  responses: ResponseFact[],
  categoryById: Map<string, CategorySnapshot>,
): ConceptStat[] {
  const groups = new Map<string, ConceptStat>();
  for (const response of responses) {
    const key = `${response.categoryId}::${response.concept}`;
    const entry =
      groups.get(key) ??
      ({
        key,
        label: response.concept,
        concept: response.concept,
        categoryId: response.categoryId,
        categoryName: categoryName(categoryById, response.categoryId),
        total: 0,
        correct: 0,
        percentage: 0,
        gapLevel: 'critical',
      } satisfies ConceptStat);
    entry.total += 1;
    if (response.isCorrect) entry.correct += 1;
    groups.set(key, entry);
  }
  return [...groups.values()]
    .map((entry) => ({
      ...entry,
      percentage: pct(entry.correct, entry.total),
      gapLevel: gapLevel(pct(entry.correct, entry.total), entry.total),
    }))
    .sort((a, b) => a.percentage - b.percentage || a.concept.localeCompare(b.concept));
}

const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: 'Easy',
  moderate: 'Moderate',
  difficult: 'Difficult',
};

export function buildStudentReport(input: {
  student: ProfileSnapshot;
  categories: CategorySnapshot[];
  attempts: AttemptSummary[];
  responses: ResponseFact[];
}): StudentReport {
  const categoryById = new Map(input.categories.map((category) => [category.id, category]));
  const submitted = input.attempts.filter(
    (attempt) => attempt.status === 'submitted' && !attempt.voidedAt,
  );
  const submittedIds = new Set(submitted.map((attempt) => attempt.id));
  const submittedResponses = input.responses.filter((response) =>
    submittedIds.has(response.attemptId),
  );
  const responses = gradedResponses(submittedResponses);
  const pendingReviewCount = submittedResponses.length - responses.length;
  // Unanswered questions are persisted as `isCorrect=false` response rows, so
  // response counts cannot distinguish them from wrong answers. Attempt totals
  // are authoritative for the headline numbers.
  const questions = submitted.reduce((sum, attempt) => sum + attempt.questionCount, 0);
  const correct = submitted.reduce((sum, attempt) => sum + attempt.correctCount, 0);
  const wrong = submitted.reduce((sum, attempt) => sum + attempt.wrongCount, 0);
  const unanswered = submitted.reduce((sum, attempt) => sum + attempt.unansweredCount, 0);
  const averageScore =
    submitted.length === 0
      ? 0
      : round(submitted.reduce((sum, attempt) => sum + attempt.percentage, 0) / submitted.length);
  const bestScore = submitted.reduce((best, attempt) => Math.max(best, attempt.percentage), 0);
  const byConcept = conceptStats(responses, categoryById);

  return {
    student: input.student,
    totals: {
      attempts: submitted.length,
      questions,
      correct,
      wrong,
      unanswered,
      accuracy: pct(correct, questions),
      averageScore,
      bestScore,
      totalTimeSeconds: submitted.reduce((sum, attempt) => sum + attempt.durationSeconds, 0),
      pendingReviewCount,
    },
    byCategory: groupResponses(
      responses,
      (response) => response.categoryId,
      (response) => categoryName(categoryById, response.categoryId),
    ),
    byConcept,
    byDifficulty: groupResponses(
      responses,
      (response) => response.difficulty,
      (response) => DIFFICULTY_LABEL[response.difficulty] ?? response.difficulty,
    ),
    byQuestionKind: questionKindStats(responses),
    weakestConcepts: byConcept.filter((concept) => concept.percentage < 60).slice(0, 10),
    strongestConcepts: [...byConcept]
      .filter((concept) => concept.percentage >= 80)
      .sort((a, b) => b.percentage - a.percentage)
      .slice(0, 10),
    recentAttempts: [...submitted]
      .sort((a, b) => (b.submittedAt ?? '').localeCompare(a.submittedAt ?? ''))
      .slice(0, 10),
  };
}

export function buildStudentList(input: {
  students: ProfileSnapshot[];
  attempts: AttemptSummary[];
  responses: ResponseFact[];
}): StudentListItem[] {
  const submittedIds = new Set(
    input.attempts
      .filter((attempt) => attempt.status === 'submitted' && !attempt.voidedAt)
      .map((attempt) => attempt.id),
  );
  const responsesByStudent = new Map<string, ResponseFact[]>();
  for (const response of input.responses) {
    if (!submittedIds.has(response.attemptId)) continue;
    const list = responsesByStudent.get(response.studentId) ?? [];
    list.push(response);
    responsesByStudent.set(response.studentId, list);
  }

  const attemptsByStudent = new Map<string, AttemptSummary[]>();
  for (const attempt of input.attempts) {
    if (attempt.status !== 'submitted' || attempt.voidedAt) continue;
    const list = attemptsByStudent.get(attempt.studentId) ?? [];
    list.push(attempt);
    attemptsByStudent.set(attempt.studentId, list);
  }

  return input.students
    .map((student) => {
      const responses = gradedResponses(responsesByStudent.get(student.id) ?? []);
      const attempts = attemptsByStudent.get(student.id) ?? [];
      const correct = responses.filter((response) => response.isCorrect).length;
      const lastAttemptAt =
        attempts
          .map((attempt) => attempt.submittedAt)
          .filter((value): value is string => Boolean(value))
          .sort()
          .at(-1) ?? null;

      return {
        student,
        attemptCount: attempts.length,
        averageScore:
          attempts.length === 0
            ? 0
            : round(
                attempts.reduce((sum, attempt) => sum + attempt.percentage, 0) / attempts.length,
              ),
        bestScore: attempts.reduce((best, attempt) => Math.max(best, attempt.percentage), 0),
        accuracy: pct(correct, responses.length),
        lastAttemptAt,
      } satisfies StudentListItem;
    })
    .sort((a, b) => {
      if (a.lastAttemptAt && b.lastAttemptAt) {
        return b.lastAttemptAt.localeCompare(a.lastAttemptAt);
      }
      if (a.lastAttemptAt) return -1;
      if (b.lastAttemptAt) return 1;
      return a.student.fullName.localeCompare(b.student.fullName);
    });
}

export function buildOverview(input: {
  students: ProfileSnapshot[];
  attempts: AttemptSummary[];
  responses: ResponseFact[];
  categories: CategorySnapshot[];
}): ClassOverview {
  const categoryById = new Map(input.categories.map((category) => [category.id, category]));
  const submitted = input.attempts.filter(
    (attempt) => attempt.status === 'submitted' && !attempt.voidedAt,
  );
  const submittedIds = new Set(submitted.map((attempt) => attempt.id));
  const responses = gradedResponses(
    input.responses.filter((response) => submittedIds.has(response.attemptId)),
  );
  const correct = responses.filter((response) => response.isCorrect).length;
  const concepts = conceptStats(responses, categoryById);

  return {
    studentCount: input.students.length,
    attemptCount: submitted.length,
    accuracy: pct(correct, responses.length),
    averageScore:
      submitted.length === 0
        ? 0
        : round(submitted.reduce((sum, attempt) => sum + attempt.percentage, 0) / submitted.length),
    byCategory: groupResponses(
      responses,
      (response) => response.categoryId,
      (response) => categoryName(categoryById, response.categoryId),
    ),
    byDifficulty: groupResponses(
      responses,
      (response) => response.difficulty,
      (response) => DIFFICULTY_LABEL[response.difficulty] ?? response.difficulty,
    ),
    byQuestionKind: questionKindStats(responses),
    hardestConcepts: concepts.slice(0, 10),
  };
}
