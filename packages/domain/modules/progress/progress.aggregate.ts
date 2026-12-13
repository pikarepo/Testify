import type {
  AttemptSummary,
  dateTimeType,
  Id,
  MidtermProgress,
  nameType,
  ResponseFact,
  StudentProgress,
  SubjectProgress,
} from 'app-shared';
import { AggregateRoot } from '../../aggregate-root';
import { Score } from '../../value-objects/score.vo';

export interface ProgressInputs {
  attempts: AttemptSummary[];
  responses: ResponseFact[];
  midterms: MidtermInput[];
  subjects: Array<{ id: Id; name: nameType }>;
  topics?: Array<{ id: Id; subjectId: Id }>;
  currentSemester?: { id: Id; name: nameType | null } | null;
}

export interface MidtermInput {
  id: Id;
  name: nameType;
  position: number;
  isActive: boolean;
  subjectIds: Id[];
  chapterIds?: Id[];
}

type ProgressAttempt = AttemptSummary & {
  subjectId?: Id | null;
  midtermId?: Id | null;
};

interface ResolvedResponse {
  response: ResponseFact;
  attempt: ProgressAttempt;
  subjectId: Id | null;
  pendingReview: boolean;
}

export function selectCurrentMidterm(midterms: MidtermInput[]): MidtermInput | null {
  const activeMidterms = midterms.filter((midterm) => midterm.isActive);
  const scopedMidterms = activeMidterms.filter((midterm) => midterm.subjectIds.length > 0);
  const pool = scopedMidterms.length > 0 ? scopedMidterms : activeMidterms;
  const sorted = [...pool];
  sorted.sort((a, b) => compareMidtermsDescending(a, b));
  return sorted[0] ?? null;
}

function compareMidtermsDescending(a: MidtermInput, b: MidtermInput): number {
  const positionDifference = b.position - a.position;
  if (positionDifference !== 0) return positionDifference;
  const nameDifference = b.name.localeCompare(a.name);
  if (nameDifference !== 0) return nameDifference;
  return b.id.localeCompare(a.id);
}

function compareMidtermsAscending(a: MidtermInput, b: MidtermInput): number {
  const positionDifference = a.position - b.position;
  if (positionDifference !== 0) return positionDifference;
  const nameDifference = a.name.localeCompare(b.name);
  if (nameDifference !== 0) return nameDifference;
  return a.id.localeCompare(b.id);
}

export class ProgressAggregate extends AggregateRoot {
  private readonly attempts: ProgressAttempt[];
  private readonly currentSemester: { id: Id; name: nameType | null } | null;
  private readonly midterms: MidtermInput[];
  private readonly resolved: ResolvedResponse[];
  private readonly responsesByAttempt: Map<string, ResolvedResponse[]>;
  private readonly subjectNameById: Map<string, nameType>;
  private readonly subjects: Array<{ id: Id; name: nameType }>;

  private constructor(input: ProgressInputs) {
    super();
    this.attempts = input.attempts.filter(
      (attempt) => attempt.status === 'submitted' && !attempt.voidedAt,
    ) as ProgressAttempt[];
    this.currentSemester = input.currentSemester ?? null;
    this.midterms = input.midterms;
    this.subjectNameById = new Map(input.subjects.map((subject) => [subject.id, subject.name]));
    this.subjects = input.subjects;

    const attemptById = new Map(this.attempts.map((attempt) => [attempt.id, attempt]));
    const topicToSubject = new Map(
      (input.topics ?? []).map((topic) => [topic.id, topic.subjectId]),
    );
    this.resolved = [];

    for (const response of input.responses) {
      const attempt = attemptById.get(response.attemptId);
      if (!attempt) continue;
      const subjectId = this.resolveSubjectId(response, attempt, topicToSubject);
      this.resolved.push({
        response,
        attempt,
        subjectId,
        pendingReview: response.gradingStatus === 'pending_review',
      });
    }

    this.responsesByAttempt = this.groupByAttempt(this.resolved);
  }

  static from(input: ProgressInputs): ProgressAggregate {
    return new ProgressAggregate(input);
  }

  get currentMidterm(): MidtermInput | null {
    return selectCurrentMidterm(this.midterms);
  }

  private resolveSubjectId(
    response: ResponseFact,
    attempt: ProgressAttempt,
    topicToSubject: Map<string, Id>,
  ): Id | null {
    const subjectFromTopic = topicToSubject.get(response.categoryId);
    if (subjectFromTopic) return subjectFromTopic;
    if (attempt.subjectId) return attempt.subjectId;
    if (response.subjectId) return response.subjectId;
    return null;
  }

  private groupByAttempt(entries: ResolvedResponse[]): Map<string, ResolvedResponse[]> {
    const grouped = new Map<string, ResolvedResponse[]>();
    for (const entry of entries) {
      const existingList = grouped.get(entry.attempt.id);
      if (existingList) {
        existingList.push(entry);
      } else {
        grouped.set(entry.attempt.id, [entry]);
      }
    }
    return grouped;
  }

  studentProgress(): StudentProgress {
    const current = this.currentMidterm;
    const sortedMidterms = this.sortMidtermsAscending(this.midterms);
    const midterms: MidtermProgress[] = sortedMidterms.map((midterm) =>
      this.buildMidtermProgress(midterm, current),
    );

    const graded = this.resolved.filter((entry) => !entry.pendingReview);
    const correct = graded.filter((entry) => entry.response.isCorrect).length;

    return {
      currentSemesterId: this.currentSemester?.id ?? null,
      currentSemesterName: this.currentSemester?.name ?? null,
      currentMidtermId: current?.id ?? null,
      currentMidtermName: current?.name ?? null,
      midterms,
      subjects: this.subjectRows(
        this.subjects.map((subject) => subject.id),
        this.resolved,
        this.attempts,
      ),
      totals: {
        attempts: this.attempts.length,
        questions: graded.length,
        accuracy: Score.percentageOf(correct, graded.length),
      },
    };
  }

  private sortMidtermsAscending(midterms: MidtermInput[]): MidtermInput[] {
    const sorted = [...midterms];
    sorted.sort((a, b) => compareMidtermsAscending(a, b));
    return sorted;
  }

  private buildMidtermProgress(
    midterm: MidtermInput,
    current: MidtermInput | null,
  ): MidtermProgress {
    const attemptIds = this.midtermAttemptIds(midterm);
    const attempts = this.attempts.filter((attempt) => attemptIds.has(attempt.id));
    const responses = this.resolved.filter((entry) => attemptIds.has(entry.attempt.id));
    const subjectIds = midterm.subjectIds.filter((id) => this.subjectNameById.has(id));

    return {
      midtermId: midterm.id,
      midtermName: midterm.name,
      position: midterm.position,
      isActive: midterm.isActive,
      current: current?.id === midterm.id,
      subjects: this.subjectRows(subjectIds, responses, attempts),
      attempts: attempts.length,
      accuracy: this.accuracyOf(responses),
    };
  }

  private accuracyOf(responses: ResolvedResponse[]): number {
    const graded = responses.filter((entry) => !entry.pendingReview);
    const correct = graded.filter((entry) => entry.response.isCorrect).length;
    return Score.percentageOf(correct, graded.length);
  }

  private countCorrect(responses: ResolvedResponse[]): number {
    return responses.filter((entry) => entry.response.isCorrect).length;
  }

  private latest(attempts: ProgressAttempt[]): dateTimeType | null {
    const submittedDates = attempts
      .map((attempt) => attempt.submittedAt)
      .filter((value): value is string => Boolean(value));
    const sortedDates = [...submittedDates];
    sortedDates.sort();
    return sortedDates.at(-1) ?? null;
  }

  private midtermAttemptIds(midterm: MidtermInput): Set<string> {
    const subjectIds = new Set(midterm.subjectIds);
    const ids = new Set<string>();

    for (const attempt of this.attempts) {
      if (attempt.midtermId) {
        if (attempt.midtermId === midterm.id) ids.add(attempt.id);
        continue;
      }
      const inScope = this.attemptInMidtermScope(attempt, subjectIds);
      if (inScope) ids.add(attempt.id);
    }

    return ids;
  }

  private attemptInMidtermScope(attempt: ProgressAttempt, subjectIds: Set<string>): boolean {
    const attemptResponses = this.responsesByAttempt.get(attempt.id) ?? [];
    return attemptResponses.some(
      (entry) => entry.subjectId !== null && subjectIds.has(entry.subjectId),
    );
  }

  private subjectRows(
    subjectIds: Id[],
    responses: ResolvedResponse[],
    attempts: ProgressAttempt[],
  ): SubjectProgress[] {
    const responsesBySubject = this.groupResponsesBySubject(responses);
    return subjectIds.map((subjectId) =>
      this.buildSubjectRow(subjectId, responsesBySubject, attempts),
    );
  }

  private groupResponsesBySubject(responses: ResolvedResponse[]): Map<string, ResolvedResponse[]> {
    const grouped = new Map<string, ResolvedResponse[]>();
    for (const entry of responses) {
      if (entry.subjectId === null) continue;
      const existingList = grouped.get(entry.subjectId);
      if (existingList) {
        existingList.push(entry);
      } else {
        grouped.set(entry.subjectId, [entry]);
      }
    }
    return grouped;
  }

  private buildSubjectRow(
    subjectId: Id,
    responsesBySubject: Map<string, ResolvedResponse[]>,
    attempts: ProgressAttempt[],
  ): SubjectProgress {
    const ownResponses = responsesBySubject.get(subjectId) ?? [];
    const graded = ownResponses.filter((entry) => !entry.pendingReview);
    const correct = this.countCorrect(graded);
    const ownAttempts = this.ownAttempts(subjectId, ownResponses, attempts);
    const weakestConcept = this.weakestConcept(graded);

    return {
      subjectId,
      subjectName: this.subjectNameById.get(subjectId) ?? subjectId,
      attempts: ownAttempts.length,
      questions: graded.length,
      correct,
      accuracy: Score.percentageOf(correct, graded.length),
      lastAttemptAt: this.latest(ownAttempts),
      weakestConcept,
    };
  }

  private ownAttempts(
    subjectId: Id,
    ownResponses: ResolvedResponse[],
    attempts: ProgressAttempt[],
  ): ProgressAttempt[] {
    const attemptIds = new Set(ownResponses.map((entry) => entry.attempt.id));
    if (ownResponses.length === 0) {
      for (const attempt of attempts) {
        if (attempt.subjectId === subjectId) attemptIds.add(attempt.id);
      }
    }
    return attempts.filter((attempt) => attemptIds.has(attempt.id));
  }

  private weakestConcept(graded: ResolvedResponse[]): string | null {
    const conceptTotals = this.conceptTotals(graded);
    const conceptStats = this.toConceptStats(conceptTotals);
    const sorted = this.sortConceptStats(conceptStats);
    const weakest = sorted[0];
    if (!weakest) return null;
    return weakest.concept;
  }

  private conceptTotals(
    graded: ResolvedResponse[],
  ): Map<string, { total: number; correct: number }> {
    const totals = new Map<string, { total: number; correct: number }>();
    for (const entry of graded) {
      const concept = entry.response.concept;
      const stat = totals.get(concept) ?? { total: 0, correct: 0 };
      stat.total += 1;
      if (entry.response.isCorrect) stat.correct += 1;
      totals.set(concept, stat);
    }
    return totals;
  }

  private toConceptStats(
    conceptTotals: Map<string, { total: number; correct: number }>,
  ): Array<{ concept: string; percentage: number }> {
    const stats: Array<{ concept: string; percentage: number }> = [];
    for (const [concept, stat] of conceptTotals) {
      const percentage = Score.percentageOf(stat.correct, stat.total);
      stats.push({ concept, percentage });
    }
    return stats;
  }

  private sortConceptStats(
    stats: Array<{ concept: string; percentage: number }>,
  ): Array<{ concept: string; percentage: number }> {
    const sorted = [...stats];
    sorted.sort((a, b) => this.compareConceptStats(a, b));
    return sorted;
  }

  private compareConceptStats(
    a: { concept: string; percentage: number },
    b: { concept: string; percentage: number },
  ): number {
    const percentageDifference = a.percentage - b.percentage;
    if (percentageDifference !== 0) return percentageDifference;
    return a.concept.localeCompare(b.concept);
  }
}
