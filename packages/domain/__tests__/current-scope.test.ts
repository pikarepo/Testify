import { describe, expect, test } from 'bun:test';
import type { ResponseFact } from '../modules/analytics/analytics.types';
import type { AttemptSummary } from '../modules/attempt/attempt.types';
import { buildStudentProgress } from '../modules/progress/progress.report';
import type { ProgressInputs } from '../modules/progress/progress.types';

const currentSemester = { id: '11111111-1111-4111-8111-111111111111', name: 'Spring 2026' };

const subjects = [
  { id: 'physics', name: 'Physics' },
  { id: 'chemistry', name: 'Chemistry' },
];

function attempt(id: string, midtermId: string): AttemptSummary {
  return {
    id,
    studentId: 'student-1',
    status: 'submitted',
    questionCount: 2,
    correctCount: 1,
    wrongCount: 1,
    unansweredCount: 0,
    percentage: 50,
    startedAt: '2026-01-02T10:00:00.000Z',
    submittedAt: '2026-01-02T10:20:00.000Z',
    durationSeconds: 1_200,
    midtermId,
    subjectId: 'physics',
  } as AttemptSummary;
}

function response(attemptId: string, overrides: Partial<ResponseFact> = {}): ResponseFact {
  return {
    attemptId,
    studentId: 'student-1',
    questionId: 'question-1',
    categoryId: 'topic-physics',
    concept: 'kinematics',
    difficulty: 'moderate',
    isCorrect: true,
    timeSpentSeconds: 30,
    submittedAt: '2026-01-02T10:20:00.000Z',
    ...overrides,
  };
}

function input(overrides: Partial<ProgressInputs> = {}): ProgressInputs {
  return {
    currentSemester,
    attempts: [],
    responses: [],
    midterms: [
      { id: 'mid-low', name: 'Midterm 1', position: 1, isActive: true, subjectIds: ['physics'] },
      {
        id: 'mid-high',
        name: 'Midterm 2',
        position: 2,
        isActive: true,
        subjectIds: ['physics', 'chemistry'],
      },
      {
        id: 'mid-closed',
        name: 'Midterm 3',
        position: 9,
        isActive: false,
        subjectIds: ['physics', 'chemistry'],
      },
    ],
    subjects,
    topics: [{ id: 'topic-physics', subjectId: 'physics' }],
    ...overrides,
  };
}

describe('current scope in the progress report', () => {
  test('passes through the server-resolved current semester', () => {
    const report = buildStudentProgress(input());

    expect(report.currentSemesterId).toBe(currentSemester.id);
    expect(report.currentSemesterName).toBe(currentSemester.name);
  });

  test('the active highest-position midterm with subjects wins', () => {
    const report = buildStudentProgress(input());

    expect(report.currentMidtermId).toBe('mid-high');
    expect(report.currentMidtermName).toBe('Midterm 2');
    expect(report.midterms.map((midterm) => midterm.current)).toEqual([false, true, false]);
    expect(
      report.midterms.find((midterm) => midterm.midtermId === 'mid-high')?.subjects,
    ).toHaveLength(2);
  });

  test('never emits answer values from response facts', () => {
    const report = buildStudentProgress(
      input({
        attempts: [attempt('a1', 'mid-high')],
        responses: [
          response('a1', {
            expectedAnswer: 'SECRET_REFERENCE_ANSWER',
            ...({
              correctOption: 3,
              answerText: 'SECRET_WRITTEN_ANSWER',
              answerHint: 'SECRET_HINT',
            } as Record<string, unknown>),
          }),
        ],
      }),
    );

    const serialised = JSON.stringify(report);
    expect(serialised).not.toContain('SECRET_REFERENCE_ANSWER');
    expect(serialised).not.toContain('SECRET_WRITTEN_ANSWER');
    expect(serialised).not.toContain('SECRET_HINT');
    expect(serialised).not.toContain('correctOption');
    expect(serialised).not.toContain('answerHint');
    expect(report.subjects[0]?.correct).toBe(1);
  });
});
