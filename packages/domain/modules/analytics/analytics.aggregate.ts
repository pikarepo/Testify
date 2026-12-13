import type {
  AttemptSummary,
  ClassOverview,
  ConceptStat,
  GroupStat,
  Id,
  nameType,
  ProfileSnapshot,
  ResponseFact,
  StudentListItem,
  StudentReport,
} from 'app-shared';
import { AggregateRoot } from '../../aggregate-root';
import { Score } from '../../value-objects/score.vo';
import type { CategorySnapshot, Difficulty } from '../quiz/question-bank';
import { QUESTION_KIND_LABELS, QUESTION_KINDS } from '../quiz/question-bank';
import { ConceptGroupVO } from './value-objects/concept-group.vo';
import { StatGroupVO } from './value-objects/stat-group.vo';

const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  easy: 'Easy',
  moderate: 'Moderate',
  difficult: 'Difficult',
};

const RECENT_ATTEMPT_LIMIT = 10;
const STRONG_CONCEPT_THRESHOLD = 80;
const WEAK_CONCEPT_THRESHOLD = 60;

export interface AnalyticsInput {
  attempts: AttemptSummary[];
  categories?: CategorySnapshot[];
  responses: ResponseFact[];
}

export class AnalyticsAggregate extends AggregateRoot {
  private readonly attempts: AttemptSummary[];
  private readonly categoryById: Map<string, CategorySnapshot>;
  private readonly responses: ResponseFact[];

  private constructor(input: AnalyticsInput) {
    super();
    this.attempts = input.attempts.filter(
      (attempt) => attempt.status === 'submitted' && !attempt.voidedAt,
    );
    this.categoryById = new Map(
      (input.categories ?? []).map((category) => [category.id, category]),
    );
    this.responses = input.responses;
  }

  static from(input: AnalyticsInput): AnalyticsAggregate {
    return new AnalyticsAggregate(input);
  }

  overview(students: ProfileSnapshot[]): ClassOverview {
    const responses = this.gradedResponses();
    const correct = responses.filter((response) => response.isCorrect).length;

    return {
      studentCount: students.length,
      attemptCount: this.attempts.length,
      accuracy: Score.percentageOf(correct, responses.length),
      averageScore: this.averageScore(),
      byCategory: this.groupResponses(
        responses,
        (response) => response.categoryId,
        (response) => this.categoryName(response.categoryId),
      ),
      byDifficulty: this.groupResponses(
        responses,
        (response) => response.difficulty,
        (response) => DIFFICULTY_LABELS[response.difficulty] ?? response.difficulty,
      ),
      byQuestionKind: this.questionKindStats(responses),
      hardestConcepts: this.conceptStats(responses).slice(0, RECENT_ATTEMPT_LIMIT),
    };
  }

  studentList(students: ProfileSnapshot[]): StudentListItem[] {
    const responsesByStudent = this.groupResponsesByStudent();
    const attemptsByStudent = this.groupAttemptsByStudent();
    const items = this.buildStudentListItems(students, responsesByStudent, attemptsByStudent);
    return this.sortStudentListItems(items);
  }

  private groupResponsesByStudent(): Map<string, ResponseFact[]> {
    const attemptIds = this.submittedAttemptIds();
    const grouped = new Map<string, ResponseFact[]>();

    for (const response of this.responses) {
      if (!attemptIds.has(response.attemptId)) continue;
      this.addToStudentList(grouped, response.studentId, response);
    }

    return grouped;
  }

  private groupAttemptsByStudent(): Map<string, AttemptSummary[]> {
    const grouped = new Map<string, AttemptSummary[]>();

    for (const attempt of this.attempts) {
      this.addToStudentList(grouped, attempt.studentId, attempt);
    }

    return grouped;
  }

  private addToStudentList<T>(grouped: Map<string, T[]>, studentId: string, item: T): void {
    const existingList = grouped.get(studentId);
    if (existingList) {
      existingList.push(item);
      return;
    }
    grouped.set(studentId, [item]);
  }

  private buildStudentListItems(
    students: ProfileSnapshot[],
    responsesByStudent: Map<string, ResponseFact[]>,
    attemptsByStudent: Map<string, AttemptSummary[]>,
  ): StudentListItem[] {
    return students.map((student) =>
      this.buildStudentListItem(student, responsesByStudent, attemptsByStudent),
    );
  }

  private buildStudentListItem(
    student: ProfileSnapshot,
    responsesByStudent: Map<string, ResponseFact[]>,
    attemptsByStudent: Map<string, AttemptSummary[]>,
  ): StudentListItem {
    const responses = this.onlyGraded(responsesByStudent.get(student.id) ?? []);
    const attempts = attemptsByStudent.get(student.id) ?? [];
    const correctCount = this.countCorrect(responses);
    const bestScore = this.bestScore(attempts);
    const lastAttemptAt = this.latestSubmittedAt(attempts);

    return {
      student,
      attemptCount: attempts.length,
      averageScore: this.averageScore(attempts),
      bestScore,
      accuracy: Score.percentageOf(correctCount, responses.length),
      lastAttemptAt,
    };
  }

  private sortStudentListItems(items: StudentListItem[]): StudentListItem[] {
    const sorted = [...items];
    sorted.sort((a, b) => this.compareStudentListItems(a, b));
    return sorted;
  }

  private compareStudentListItems(a: StudentListItem, b: StudentListItem): number {
    if (a.lastAttemptAt && b.lastAttemptAt) {
      return b.lastAttemptAt.localeCompare(a.lastAttemptAt);
    }
    if (a.lastAttemptAt) return -1;
    if (b.lastAttemptAt) return 1;
    return a.student.fullName.localeCompare(b.student.fullName);
  }

  studentReport(student: ProfileSnapshot): StudentReport {
    const submittedResponses = this.responsesForSubmittedAttempts();
    const responses = this.onlyGraded(submittedResponses);
    const byConcept = this.conceptStats(responses);

    return {
      student,
      totals: this.buildStudentTotals(submittedResponses.length, responses.length),
      byCategory: this.groupResponses(
        responses,
        (response) => response.categoryId,
        (response) => this.categoryName(response.categoryId),
      ),
      byConcept,
      byDifficulty: this.groupResponses(
        responses,
        (response) => response.difficulty,
        (response) => DIFFICULTY_LABELS[response.difficulty] ?? response.difficulty,
      ),
      byQuestionKind: this.questionKindStats(responses),
      weakestConcepts: this.weakestConcepts(byConcept),
      strongestConcepts: this.strongestConcepts(byConcept),
      recentAttempts: this.recentAttempts(),
    };
  }

  private buildStudentTotals(
    submittedResponseCount: number,
    gradedResponseCount: number,
  ): StudentReport['totals'] {
    const questions = this.sumAttempts((attempt) => attempt.questionCount);
    const correct = this.sumAttempts((attempt) => attempt.correctCount);
    const wrong = this.sumAttempts((attempt) => attempt.wrongCount);
    const unanswered = this.sumAttempts((attempt) => attempt.unansweredCount);
    const totalTimeSeconds = this.sumAttempts((attempt) => attempt.durationSeconds);

    return {
      attempts: this.attempts.length,
      questions,
      correct,
      wrong,
      unanswered,
      accuracy: Score.percentageOf(correct, questions),
      averageScore: this.averageScore(),
      bestScore: this.bestScore(this.attempts),
      totalTimeSeconds,
      pendingReviewCount: submittedResponseCount - gradedResponseCount,
    };
  }

  private sumAttempts(extract: (attempt: AttemptSummary) => number): number {
    return this.attempts.reduce((sum, attempt) => sum + extract(attempt), 0);
  }

  private bestScore(attempts: AttemptSummary[]): number {
    return attempts.reduce((best, attempt) => Math.max(best, attempt.percentage), 0);
  }

  private countCorrect(responses: ResponseFact[]): number {
    return responses.filter((response) => response.isCorrect).length;
  }

  private weakestConcepts(byConcept: ConceptStat[]): ConceptStat[] {
    return byConcept
      .filter((concept) => concept.percentage < WEAK_CONCEPT_THRESHOLD)
      .slice(0, RECENT_ATTEMPT_LIMIT);
  }

  private strongestConcepts(byConcept: ConceptStat[]): ConceptStat[] {
    const strongConcepts = byConcept.filter(
      (concept) => concept.percentage >= STRONG_CONCEPT_THRESHOLD,
    );
    const sorted = [...strongConcepts];
    sorted.sort((a, b) => b.percentage - a.percentage);
    return sorted.slice(0, RECENT_ATTEMPT_LIMIT);
  }

  private recentAttempts(): AttemptSummary[] {
    const sorted = [...this.attempts];
    sorted.sort((a, b) => this.compareRecentAttempts(a, b));
    return sorted.slice(0, RECENT_ATTEMPT_LIMIT);
  }

  private compareRecentAttempts(a: AttemptSummary, b: AttemptSummary): number {
    const bSubmittedAt = b.submittedAt ?? '';
    const aSubmittedAt = a.submittedAt ?? '';
    return bSubmittedAt.localeCompare(aSubmittedAt);
  }

  private submittedAttemptIds(): Set<string> {
    return new Set(this.attempts.map((attempt) => attempt.id));
  }

  private averageScore(attempts = this.attempts): number {
    if (attempts.length === 0) return 0;
    const total = attempts.reduce((sum, attempt) => sum + attempt.percentage, 0);
    return Math.round((total / attempts.length) * 100) / 100;
  }

  private categoryName(id: Id): nameType {
    return this.categoryById.get(id)?.name ?? id;
  }

  private conceptStats(responses: ResponseFact[]): ConceptStat[] {
    const groups = this.createConceptGroups(responses);
    const stats = this.convertConceptGroups(groups);
    return this.sortConceptStats(stats);
  }

  private createConceptGroups(responses: ResponseFact[]): ConceptGroupVO[] {
    const groups = new Map<string, ConceptGroupVO>();

    for (const response of responses) {
      const key = `${response.categoryId}::${response.concept}`;
      const group = this.getOrCreateConceptGroup(groups, response, key);
      group.add(response.isCorrect);
    }

    return [...groups.values()];
  }

  private getOrCreateConceptGroup(
    groups: Map<string, ConceptGroupVO>,
    response: ResponseFact,
    key: string,
  ): ConceptGroupVO {
    const existingGroup = groups.get(key);
    if (existingGroup) {
      return existingGroup;
    }
    const newGroup = new ConceptGroupVO(
      response.concept,
      response.categoryId,
      this.categoryName(response.categoryId),
    );
    groups.set(key, newGroup);
    return newGroup;
  }

  private convertConceptGroups(groups: ConceptGroupVO[]): ConceptStat[] {
    return groups.map((group) => group.toReadModel());
  }

  private sortConceptStats(stats: ConceptStat[]): ConceptStat[] {
    const sorted = [...stats];
    sorted.sort((a, b) => this.compareConceptStats(a, b));
    return sorted;
  }

  private compareConceptStats(a: ConceptStat, b: ConceptStat): number {
    const percentageDifference = a.percentage - b.percentage;
    if (percentageDifference !== 0) {
      return percentageDifference;
    }
    return a.concept.localeCompare(b.concept);
  }

  private gradedResponses(): ResponseFact[] {
    return this.onlyGraded(this.responsesForSubmittedAttempts());
  }

  private groupResponses(
    responses: ResponseFact[],
    keyOf: (response: ResponseFact) => string,
    labelOf: (response: ResponseFact) => string,
  ): GroupStat[] {
    const groups = this.createGroups(responses, keyOf, labelOf);
    const stats = this.convertToReadModels(groups);
    return this.sortStats(stats);
  }

  private createGroups(
    responses: ResponseFact[],
    keyOf: (response: ResponseFact) => string,
    labelOf: (response: ResponseFact) => string,
  ): StatGroupVO[] {
    const groups = new Map<string, StatGroupVO>();

    for (const response of responses) {
      const key = keyOf(response);
      const group = this.getOrCreateGroup(groups, response, key, labelOf);
      group.add(response.isCorrect);
    }

    return [...groups.values()];
  }

  private getOrCreateGroup(
    groups: Map<string, StatGroupVO>,
    response: ResponseFact,
    key: string,
    labelOf: (response: ResponseFact) => string,
  ): StatGroupVO {
    const existingGroup = groups.get(key);
    if (existingGroup) {
      return existingGroup;
    }
    const newGroup = new StatGroupVO(key, labelOf(response));
    groups.set(key, newGroup);
    return newGroup;
  }

  private convertToReadModels(groups: StatGroupVO[]): GroupStat[] {
    return groups.map((group) => group.toReadModel());
  }

  private sortStats(stats: GroupStat[]): GroupStat[] {
    const sorted = [...stats];
    sorted.sort((a, b) => this.compareStats(a, b));
    return sorted;
  }

  private compareStats(a: GroupStat, b: GroupStat): number {
    const percentageDifference = a.percentage - b.percentage;
    if (percentageDifference !== 0) {
      return percentageDifference;
    }
    return a.label.localeCompare(b.label);
  }

  private latestSubmittedAt(attempts: AttemptSummary[]): string | null {
    const submittedDates = attempts
      .map((attempt) => attempt.submittedAt)
      .filter((value): value is string => Boolean(value));
    const sortedDates = [...submittedDates];
    sortedDates.sort();
    return sortedDates.at(-1) ?? null;
  }

  private onlyGraded(responses: ResponseFact[]): ResponseFact[] {
    return responses.filter((response) => response.gradingStatus !== 'pending_review');
  }

  private questionKindStats(responses: ResponseFact[]): GroupStat[] {
    const groups = this.createQuestionKindGroups(responses);
    const stats = this.convertToReadModels(groups);
    return this.sortQuestionKindStats(stats);
  }

  private createQuestionKindGroups(responses: ResponseFact[]): StatGroupVO[] {
    const groups = new Map<string, StatGroupVO>();

    for (const response of responses) {
      const group = this.getOrCreateQuestionKindGroup(groups, response);
      group.add(response.isCorrect);
    }

    return [...groups.values()];
  }

  private getOrCreateQuestionKindGroup(
    groups: Map<string, StatGroupVO>,
    response: ResponseFact,
  ): StatGroupVO {
    const key = response.questionKind ?? 'unknown';
    const existingGroup = groups.get(key);
    if (existingGroup) {
      return existingGroup;
    }
    const label = this.questionKindLabel(key);
    const newGroup = new StatGroupVO(key, label);
    groups.set(key, newGroup);
    return newGroup;
  }

  private questionKindLabel(key: string): string {
    const knownLabel = QUESTION_KIND_LABELS[key as keyof typeof QUESTION_KIND_LABELS];
    if (knownLabel !== undefined) {
      return knownLabel;
    }
    if (key === 'unknown') {
      return 'Unknown';
    }
    return key;
  }

  private sortQuestionKindStats(stats: GroupStat[]): GroupStat[] {
    const orderByKind = this.questionKindOrder();
    const sorted = [...stats];
    sorted.sort((a, b) => this.compareQuestionKindStats(a, b, orderByKind));
    return sorted;
  }

  private questionKindOrder(): Map<string, number> {
    const order = new Map<string, number>();
    QUESTION_KINDS.forEach((kind, index) => {
      order.set(kind, index);
    });
    return order;
  }

  private compareQuestionKindStats(
    a: GroupStat,
    b: GroupStat,
    orderByKind: Map<string, number>,
  ): number {
    const aOrder = orderByKind.get(a.key) ?? Number.MAX_SAFE_INTEGER;
    const bOrder = orderByKind.get(b.key) ?? Number.MAX_SAFE_INTEGER;
    const orderDifference = aOrder - bOrder;
    if (orderDifference !== 0) {
      return orderDifference;
    }
    const labelDifference = a.label.localeCompare(b.label);
    if (labelDifference !== 0) {
      return labelDifference;
    }
    return a.key.localeCompare(b.key);
  }

  private responsesForSubmittedAttempts(): ResponseFact[] {
    const attemptIds = this.submittedAttemptIds();
    return this.responses.filter((response) => attemptIds.has(response.attemptId));
  }
}
