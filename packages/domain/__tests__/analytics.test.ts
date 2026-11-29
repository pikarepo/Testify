import { describe, expect, test } from 'bun:test';
import { buildOverview, buildStudentReport } from '../modules/analytics/analytics.report';
import type { AttemptSummary } from '../modules/attempt/attempt.types';
import type { CategorySnapshot } from '../modules/quiz/quiz.types';
import type { ResponseFact } from '../modules/analytics/analytics.types';

const categories: CategorySnapshot[] = [
  { id: 'voltage', name: 'Voltage', description: 'Voltage concepts', weightPercent: 50, sortOrder: 1 },
  { id: 'current', name: 'Current', description: 'Current concepts', weightPercent: 50, sortOrder: 2 },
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

describe('buildStudentReport', () => {
  test('identifies weak concepts and overall accuracy', () => {
    const report = buildStudentReport({
      student: {
        id: 'student-1',
        email: 'student@example.com',
        fullName: 'Student One',
        role: 'student',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      categories,
      attempts: [attempt],
      responses,
    });

    expect(report.totals.attempts).toBe(1);
    expect(report.totals.questions).toBe(4);
    expect(report.totals.correct).toBe(2);
    // The fixture has one wrong answer and one unanswered question persisted as
    // isCorrect=false. Totals must come from the attempt, not the response rows.
    expect(report.totals.wrong).toBe(1);
    expect(report.totals.unanswered).toBe(1);
    expect(
      report.totals.correct + report.totals.wrong + report.totals.unanswered,
    ).toBe(report.totals.questions);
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
    const report = buildStudentReport({
      student: {
        id: 'student-1',
        email: 'student@example.com',
        fullName: 'Student One',
        role: 'student',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      categories,
      attempts: [{ ...attempt, voidedAt: '2026-01-01T10:15:00.000Z' }],
      responses,
    });

    expect(report.totals.attempts).toBe(0);
    expect(report.totals.questions).toBe(0);
    expect(report.byConcept).toHaveLength(0);
    expect(report.recentAttempts).toHaveLength(0);
  });
});

describe('buildOverview', () => {
  test('aggregates class-level concept weakness', () => {
    const overview = buildOverview({
      students: [
        {
          id: 'student-1',
          email: 'student@example.com',
          fullName: 'Student One',
          role: 'student',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      attempts: [attempt],
      responses,
      categories,
    });

    expect(overview.studentCount).toBe(1);
    expect(overview.attemptCount).toBe(1);
    expect(overview.accuracy).toBe(50);
    expect(overview.hardestConcepts[0]?.concept).toBe('drift direction');
  });
});
