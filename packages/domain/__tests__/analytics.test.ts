import { describe, expect, test } from 'bun:test';
import type { AttemptSummary, ResponseFact } from 'app-shared';
import { AnalyticsAggregate } from '../modules/analytics/analytics.aggregate';
import type { CategorySnapshot } from '../modules/quiz/question-bank';
import { QUESTION_KIND_LABELS, QUESTION_KINDS } from '../modules/quiz/question-bank';

const categories: CategorySnapshot[] = [
  {
    id: 'voltage',
    name: 'Voltage',
    description: 'Voltage concepts',
    weightPercent: 50,
    sortOrder: 1,
  },
  {
    id: 'current',
    name: 'Current',
    description: 'Current concepts',
    weightPercent: 50,
    sortOrder: 2,
  },
];

const attempt: AttemptSummary = {
  id: 'attempt-1',
  studentId: 'student-1',
  status: 'submitted',
  questionCount: 4,
  correctCount: 2,
  wrongCount: 1,
  unansweredCount: 1,
  percentage: 50,
  startedAt: '2026-01-01T10:00:00.000Z',
  submittedAt: '2026-01-01T10:10:00.000Z',
  durationSeconds: 600,
};

function fact(
  questionId: string,
  categoryId: string,
  concept: string,
  isCorrect: boolean,
): ResponseFact {
  return {
    attemptId: 'attempt-1',
    studentId: 'student-1',
    questionId,
    categoryId,
    concept,
    difficulty: 'moderate',
    isCorrect,
    timeSpentSeconds: 30,
    submittedAt: '2026-01-01T10:10:00.000Z',
  };
}

const responses: ResponseFact[] = [
  fact('q001', 'voltage', 'voltage definition', true),
  fact('q002', 'voltage', 'work per charge', false),
  fact('q003', 'current', 'charge flow', true),
  fact('q004', 'current', 'drift direction', false),
];

describe('AnalyticsAggregate.studentReport', () => {
  test('identifies weak concepts and overall accuracy', () => {
    const student = {
      id: 'student-1',
      email: 'student@example.com',
      fullName: 'Student One',
      role: 'student' as const,
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const report = AnalyticsAggregate.from({
      categories,
      attempts: [attempt],
      responses,
    }).studentReport(student);

    expect(report.totals.attempts).toBe(1);
    expect(report.totals.questions).toBe(4);
    expect(report.totals.correct).toBe(2);
    // The fixture has one wrong answer and one unanswered question persisted as
    // isCorrect=false. Totals must come from the attempt, not the response rows.
    expect(report.totals.wrong).toBe(1);
    expect(report.totals.unanswered).toBe(1);
    expect(report.totals.correct + report.totals.wrong + report.totals.unanswered).toBe(
      report.totals.questions,
    );
    expect(report.totals.accuracy).toBe(50);
    expect(report.weakestConcepts.map((concept) => concept.concept)).toEqual([
      'drift direction',
      'work per charge',
    ]);
    expect(report.weakestConcepts[0]?.gapLevel).toBe('critical');
    expect(report.byCategory).toHaveLength(2);
    expect(report.student.fullName).toBe('Student One');
  });

  test('excludes voided attempts and their responses', () => {
    const student = {
      id: 'student-1',
      email: 'student@example.com',
      fullName: 'Student One',
      role: 'student' as const,
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const report = AnalyticsAggregate.from({
      categories,
      attempts: [{ ...attempt, voidedAt: '2026-01-01T10:15:00.000Z' }],
      responses,
    }).studentReport(student);

    expect(report.totals.attempts).toBe(0);
    expect(report.totals.questions).toBe(0);
    expect(report.byConcept).toHaveLength(0);
    expect(report.recentAttempts).toHaveLength(0);
  });
});

describe('AnalyticsAggregate.overview', () => {
  test('aggregates class-level concept weakness', () => {
    const students = [
      {
        id: 'student-1',
        email: 'student@example.com',
        fullName: 'Student One',
        role: 'student' as const,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ];
    const overview = AnalyticsAggregate.from({
      attempts: [attempt],
      responses,
      categories,
    }).overview(students);

    expect(overview.studentCount).toBe(1);
    expect(overview.attemptCount).toBe(1);
    expect(overview.accuracy).toBe(50);
    expect(overview.hardestConcepts[0]?.concept).toBe('drift direction');
  });

  test('groups by question kind in canonical order and ignores pending review responses', () => {
    const [first, second, third] = QUESTION_KINDS;
    const mixed: ResponseFact[] = [
      { ...fact('k1', 'voltage', 'obj-one', true), questionKind: first },
      { ...fact('k2', 'voltage', 'obj-two', false), questionKind: first },
      { ...fact('k3', 'current', 'short-one', true), questionKind: second },
      { ...fact('k4', 'current', 'long-one', false), questionKind: third },
      {
        ...fact('k5', 'voltage', 'awaiting-review', false),
        questionKind: second,
        gradingStatus: 'pending_review',
        awardedMarks: 0,
      },
    ];
    const student = {
      id: 'student-1',
      email: 'student@example.com',
      fullName: 'Student One',
      role: 'student' as const,
      createdAt: '2026-01-01T00:00:00.000Z',
    };

    const report = AnalyticsAggregate.from({
      categories,
      attempts: [attempt],
      responses: mixed,
    }).studentReport(student);
    expect(report.byQuestionKind.map((row) => row.key)).toEqual([first, second, third]);
    expect(report.byQuestionKind.map((row) => row.label)).toEqual([
      QUESTION_KIND_LABELS[first],
      QUESTION_KIND_LABELS[second],
      QUESTION_KIND_LABELS[third],
    ]);
    expect(report.byQuestionKind.map((row) => [row.total, row.correct, row.percentage])).toEqual([
      [2, 1, 50],
      [1, 1, 100],
      [1, 0, 0],
    ]);
    expect(report.totals.pendingReviewCount).toBe(1);
    expect(report.byConcept.map((row) => row.concept)).not.toContain('awaiting-review');
    expect(report.byCategory.find((row) => row.key === 'voltage')).toMatchObject({
      total: 2,
      correct: 1,
      percentage: 50,
    });

    const overview = AnalyticsAggregate.from({
      attempts: [attempt],
      responses: mixed,
      categories,
    }).overview([student]);
    expect(overview.byQuestionKind).toHaveLength(3);
    expect(overview.accuracy).toBe(50);
  });
});
