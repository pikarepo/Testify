import { Score } from '../../value-objects/score.vo';
import type { ResponseFact } from '../analytics/analytics.types';
import type { AttemptSummary } from '../attempt/attempt.types';
import type {
  MidtermProgress,
  ProgressInputs,
  StudentProgress,
  SubjectProgress,
} from './progress.types';

/** Attempt summaries gain catalog scope once the API projects them. */
type ProgressAttempt = AttemptSummary & {
  subjectId?: string | null;
  midtermId?: string | null;
};

interface ResolvedResponse {
  response: ResponseFact;
  attempt: ProgressAttempt;
  subjectId: string | null;
  pendingReview: boolean;
}

export interface MidtermInput {
  id: string;
  name: string;
  position: number;
  isActive: boolean;
  subjectIds: string[];
  /** Optional catalog chapters; progress itself only needs subjects. */
  chapterIds?: string[];
}

function latest(attempts: ProgressAttempt[]): string | null {
  return (
    attempts
      .map((attempt) => attempt.submittedAt)
      .filter((value): value is string => Boolean(value))
      .sort()
      .at(-1) ?? null
  );
}

function accuracyOf(responses: ResolvedResponse[]): number {
  const graded = responses.filter((entry) => !entry.pendingReview);
  const correct = graded.filter((entry) => entry.response.isCorrect).length;
  return Score.percentageOf(correct, graded.length);
}

function subjectRows(
  subjectIds: string[],
  responses: ResolvedResponse[],
  attempts: ProgressAttempt[],
  subjectNameById: Map<string, string>,
): SubjectProgress[] {
  return subjectIds.map((subjectId) => {
    const ownResponses = responses.filter((entry) => entry.subjectId === subjectId);
    const graded = ownResponses.filter((entry) => !entry.pendingReview);
    const correct = graded.filter((entry) => entry.response.isCorrect).length;

    // An attempt belongs to every subject it answered, and to its own subject
    // when it has no resolvable responses (e.g. legacy rows without topics).
    const attemptIds = new Set(ownResponses.map((entry) => entry.attempt.id));
    if (ownResponses.length === 0) {
      for (const attempt of attempts) {
        if (attempt.subjectId === subjectId) attemptIds.add(attempt.id);
      }
    }
    const ownAttempts = attempts.filter((attempt) => attemptIds.has(attempt.id));

    const conceptTotals = new Map<string, { total: number; correct: number }>();
    for (const entry of graded) {
      const concept = entry.response.concept;
      const stat = conceptTotals.get(concept) ?? { total: 0, correct: 0 };
      stat.total += 1;
      if (entry.response.isCorrect) stat.correct += 1;
      conceptTotals.set(concept, stat);
    }
    const weakestConcept =
      [...conceptTotals.entries()]
        .map(([concept, stat]) => ({
          concept,
          percentage: Score.percentageOf(stat.correct, stat.total),
        }))
        .sort((a, b) => a.percentage - b.percentage || a.concept.localeCompare(b.concept))[0]
        ?.concept ?? null;

    return {
      subjectId,
      subjectName: subjectNameById.get(subjectId) ?? subjectId,
      attempts: ownAttempts.length,
      questions: graded.length,
      correct,
      accuracy: Score.percentageOf(correct, graded.length),
      lastAttemptAt: latest(ownAttempts),
      weakestConcept,
    } satisfies SubjectProgress;
  });
}

/**
 * The single source of truth for the current midterm.
 *
 * Highest position wins; ties go to the latest name and then latest id. An
 * active midterm with subjects is preferred over an unscoped active one. The
 * API uses this same helper for catalog scope and attempt attribution so a
 * student can never answer the previous period while this one is current.
 */
export function selectCurrentMidterm(midterms: MidtermInput[]): MidtermInput | null {
  const active = midterms.filter((midterm) => midterm.isActive);
  const scoped = active.filter((midterm) => midterm.subjectIds.length > 0);
  const pool = scoped.length > 0 ? scoped : active;
  return (
    [...pool].sort(
      (a, b) => b.position - a.position || b.name.localeCompare(a.name) || b.id.localeCompare(a.id),
    )[0] ?? null
  );
}

function midtermAttemptIds(
  midterm: MidtermInput,
  attempts: ProgressAttempt[],
  responsesByAttempt: Map<string, ResolvedResponse[]>,
): Set<string> {
  const subjectIds = new Set(midterm.subjectIds);
  const ids = new Set<string>();
  for (const attempt of attempts) {
    if (attempt.midtermId) {
      if (attempt.midtermId === midterm.id) ids.add(attempt.id);
      continue;
    }
    const inScope = (responsesByAttempt.get(attempt.id) ?? []).some(
      (entry) => entry.subjectId !== null && subjectIds.has(entry.subjectId),
    );
    if (inScope) ids.add(attempt.id);
  }
  return ids;
}

export function buildStudentProgress(input: ProgressInputs): StudentProgress {
  const submitted = input.attempts.filter(
    (attempt) => attempt.status === 'submitted' && !attempt.voidedAt,
  ) as ProgressAttempt[];
  const attemptById = new Map(submitted.map((attempt) => [attempt.id, attempt]));
  const subjectNameById = new Map(input.subjects.map((subject) => [subject.id, subject.name]));
  const topicToSubject = new Map((input.topics ?? []).map((topic) => [topic.id, topic.subjectId]));

  const resolved: ResolvedResponse[] = [];
  for (const response of input.responses) {
    const attempt = attemptById.get(response.attemptId);
    if (!attempt) continue;
    resolved.push({
      response,
      attempt,
      // Legacy responses store a topic id in categoryId; newer rows can carry
      // the subject directly. The attempt's subject is the final fallback.
      subjectId:
        topicToSubject.get(response.categoryId) ??
        attempt.subjectId ??
        response.subjectId ??
        null,
      pendingReview: response.gradingStatus === 'pending_review',
    });
  }

  const responsesByAttempt = new Map<string, ResolvedResponse[]>();
  for (const entry of resolved) {
    const list = responsesByAttempt.get(entry.attempt.id) ?? [];
    list.push(entry);
    responsesByAttempt.set(entry.attempt.id, list);
  }

  const current = selectCurrentMidterm(input.midterms);
  const midterms: MidtermProgress[] = [...input.midterms]
    .sort(
      (a, b) => a.position - b.position || a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
    )
    .map((midterm) => {
      const ids = midtermAttemptIds(midterm, submitted, responsesByAttempt);
      const attempts = submitted.filter((attempt) => ids.has(attempt.id));
      const responses = resolved.filter((entry) => ids.has(entry.attempt.id));
      const scopedSubjectIds = midterm.subjectIds.filter((id) => subjectNameById.has(id));

      return {
        midtermId: midterm.id,
        midtermName: midterm.name,
        position: midterm.position,
        isActive: midterm.isActive,
        current: current?.id === midterm.id,
        subjects: subjectRows(scopedSubjectIds, responses, attempts, subjectNameById),
        attempts: attempts.length,
        accuracy: accuracyOf(responses),
      } satisfies MidtermProgress;
    });

  const totalsGraded = resolved.filter((entry) => !entry.pendingReview);
  const totalsCorrect = totalsGraded.filter((entry) => entry.response.isCorrect).length;

  return {
    currentSemesterId: input.currentSemester?.id ?? null,
    currentSemesterName: input.currentSemester?.name ?? null,
    currentMidtermId: current?.id ?? null,
    currentMidtermName: current?.name ?? null,
    midterms,
    subjects: subjectRows(
      input.subjects.map((subject) => subject.id),
      resolved,
      submitted,
      subjectNameById,
    ),
    totals: {
      attempts: submitted.length,
      questions: totalsGraded.length,
      accuracy: Score.percentageOf(totalsCorrect, totalsGraded.length),
    },
  };
}
