import { describe, expect, test } from 'bun:test';
import type { ResponseFact } from '../modules/analytics/analytics.types';
import type { AttemptSummary } from '../modules/attempt/attempt.types';
import { buildStudentProgress } from '../modules/progress/progress.report';
import type { ProgressInputs } from '../modules/progress/progress.types';

const physics = { id: 'physics', name: 'Physics' };
const chemistry = { id: 'chemistry', name: 'Chemistry' };
const submittedAt = '2026-02-03T12:00:00.000Z';

function attempt(overrides: Partial<AttemptSummary> = {}): AttemptSummary {
  return {
    id: 'attempt-1',
    studentId: 'student-1',
    status: 'submitted',
    questionCount: 1,
    correctCount: 1,
    wrongCount: 0,
    unansweredCount: 0,
    percentage: 100,
    startedAt: '2026-02-03T11:40:00.000Z',
    submittedAt,
    durationSeconds: 1_200,
    subjectId: physics.id,
    midtermId: 'mid-term-2',
    ...overrides,
  };
}

function response(questionId: string, overrides: Partial<ResponseFact> = {}): ResponseFact {
  return {
    attemptId: 'attempt-1',
    studentId: 'student-1',
    questionId,
    categoryId: 'topic-physics',
    concept: 'kinematics',
    difficulty: 'moderate',
    isCorrect: true,
    timeSpentSeconds: 30,
    submittedAt,
    gradingStatus: 'graded',
    awardedMarks: 100,
    ...overrides,
  };
}

function inputs(overrides: Partial<ProgressInputs> = {}): ProgressInputs {
  return {
    attempts: [],
    responses: [],
    midterms: [],
    subjects: [physics, chemistry],
    topics: [{ id: 'topic-physics', subjectId: physics.id }],
    ...overrides,
  };
}

describe('progress current-scope and grading edge cases', () => {
  test('no active midterm leaves the current scope null and no midterm current', () => {
    const report = buildStudentProgress(
      inputs({
        midterms: [
          {
            id: 'closed-low',
            name: 'Midterm 1',
            position: 1,
            isActive: false,
            subjectIds: ['physics'],
          },
          {
            id: 'closed-high',
            name: 'Midterm 2',
            position: 9,
            isActive: false,
            subjectIds: ['physics', 'chemistry'],
          },
        ],
      }),
    );

    expect(report.currentMidtermId).toBeNull();
    expect(report.currentMidtermName).toBeNull();
    expect(report.midterms).toHaveLength(2);
    expect(report.midterms.some((midterm) => midterm.current)).toBe(false);
  });

  test('the highest-position active midterm with subjects wins', () => {
    const report = buildStudentProgress(
      inputs({
        midterms: [
          { id: 'mid-low', name: 'Low', position: 1, isActive: true, subjectIds: ['physics'] },
          {
            id: 'mid-high',
            name: 'High',
            position: 4,
            isActive: true,
            subjectIds: ['chemistry'],
          },
          {
            id: 'mid-closed',
            name: 'Closed',
            position: 99,
            isActive: false,
            subjectIds: ['physics', 'chemistry'],
          },
        ],
      }),
    );

    expect(report.currentMidtermId).toBe('mid-high');
    expect(report.currentMidtermName).toBe('High');
    expect(
      report.midterms.filter((midterm) => midterm.current).map((midterm) => midterm.midtermId),
    ).toEqual(['mid-high']);
  });

  test('an active midterm with subjects is preferred over unscoped active midterms', () => {
    const report = buildStudentProgress(
      inputs({
        midterms: [
          { id: 'unscoped', name: 'Unscoped', position: 20, isActive: true, subjectIds: [] },
          { id: 'scoped', name: 'Scoped', position: 2, isActive: true, subjectIds: ['physics'] },
        ],
      }),
    );

    expect(report.currentMidtermId).toBe('scoped');

    const onlyUnscoped = buildStudentProgress(
      inputs({
        midterms: [
          { id: 'unscoped-low', name: 'Low', position: 1, isActive: true, subjectIds: [] },
          { id: 'unscoped-high', name: 'High', position: 8, isActive: true, subjectIds: [] },
        ],
      }),
    );

    expect(onlyUnscoped.currentMidtermId).toBe('unscoped-high');
  });

  test('position ties fall back to the latest name and then the latest id', () => {
    const byName = buildStudentProgress(
      inputs({
        midterms: [
          { id: 'mid-a', name: 'Alpha', position: 3, isActive: true, subjectIds: ['physics'] },
          { id: 'mid-z', name: 'Zulu', position: 3, isActive: true, subjectIds: ['chemistry'] },
        ],
      }),
    );
    expect(byName.currentMidtermId).toBe('mid-z');

    const byId = buildStudentProgress(
      inputs({
        midterms: [
          { id: 'id-a', name: 'Final', position: 3, isActive: true, subjectIds: ['physics'] },
          { id: 'id-z', name: 'Final', position: 3, isActive: true, subjectIds: ['chemistry'] },
        ],
      }),
    );
    expect(byId.currentMidtermId).toBe('id-z');
    expect(byId.currentMidtermName).toBe('Final');
  });

  test('pending-review responses stay out of denominators and reviewed marks count as correct', () => {
    const report = buildStudentProgress(
      inputs({
        attempts: [attempt()],
        responses: [
          response('q1'),
          response('q2', { isCorrect: false, awardedMarks: 0 }),
          response('q3', {
            gradingStatus: 'pending_review',
            isCorrect: false,
            awardedMarks: 0,
            concept: 'pending-wrong',
          }),
          response('q4', {
            gradingStatus: 'pending_review',
            isCorrect: true,
            awardedMarks: 90,
            concept: 'pending-right',
          }),
          response('q5', { isCorrect: true, awardedMarks: 75, concept: 'moles' }),
        ],
      }),
    );

    const physicsRow = report.subjects.find((row) => row.subjectId === physics.id)!;
    expect(physicsRow).toMatchObject({
      attempts: 1,
      questions: 3,
      correct: 2,
      accuracy: 66.67,
      weakestConcept: 'kinematics',
    });
    expect(report.totals).toEqual({ attempts: 1, questions: 3, accuracy: 66.67 });
  });

  test('subject-level and totals-level accuracy use only graded responses', () => {
    const report = buildStudentProgress(
      inputs({
        attempts: [attempt()],
        midterms: [
          {
            id: 'mid-term-2',
            name: 'Midterm 2',
            position: 2,
            isActive: true,
            subjectIds: ['physics', 'chemistry'],
          },
        ],
        topics: [
          { id: 'topic-physics', subjectId: physics.id },
          { id: 'topic-chemistry', subjectId: chemistry.id },
        ],
        responses: [
          response('q1', { concept: 'energy' }),
          response('q2', {
            categoryId: 'topic-chemistry',
            subjectId: chemistry.id,
            concept: 'moles',
            isCorrect: false,
            awardedMarks: 0,
          }),
          response('q3', {
            categoryId: 'topic-chemistry',
            subjectId: chemistry.id,
            concept: 'moles',
            gradingStatus: 'pending_review',
          }),
          response('q4', {
            concept: 'energy',
            gradingStatus: 'pending_review',
            isCorrect: false,
            awardedMarks: 0,
          }),
        ],
      }),
    );

    expect(report.subjects.find((row) => row.subjectId === physics.id)).toMatchObject({
      attempts: 1,
      questions: 1,
      correct: 1,
      accuracy: 100,
    });
    expect(report.subjects.find((row) => row.subjectId === chemistry.id)).toMatchObject({
      attempts: 1,
      questions: 1,
      correct: 0,
      accuracy: 0,
    });
    expect(report.totals).toEqual({ attempts: 1, questions: 2, accuracy: 50 });
    expect(report.midterms.find((midterm) => midterm.current)).toMatchObject({
      attempts: 1,
      accuracy: 50,
    });
  });

  test('server-resolved current semester fields pass through unchanged', () => {
    const semester = { id: '11111111-1111-4111-8111-111111111111', name: 'Spring 2026' };
    const report = buildStudentProgress(inputs({ currentSemester: semester }));

    expect(report.currentSemesterId).toBe(semester.id);
    expect(report.currentSemesterName).toBe(semester.name);

    const unnamed = buildStudentProgress(
      inputs({ currentSemester: { id: 'semester-without-name', name: null } }),
    );
    expect(unnamed.currentSemesterId).toBe('semester-without-name');
    expect(unnamed.currentSemesterName).toBeNull();

    const absent = buildStudentProgress(inputs({ currentSemester: null }));
    expect(absent.currentSemesterId).toBeNull();
    expect(absent.currentSemesterName).toBeNull();
  });

  test('zero attempts yields empty collections and zeroed accuracy', () => {
    const empty = buildStudentProgress(
      inputs({ attempts: [], responses: [], midterms: [], subjects: [] }),
    );

    expect(empty.midterms).toEqual([]);
    expect(empty.subjects).toEqual([]);
    expect(empty.totals).toEqual({ attempts: 0, questions: 0, accuracy: 0 });
    expect(empty.currentMidtermId).toBeNull();
    expect(empty.currentMidtermName).toBeNull();
    expect(empty.currentSemesterId).toBeNull();
    expect(empty.currentSemesterName).toBeNull();

    const withCatalog = buildStudentProgress(
      inputs({
        midterms: [
          {
            id: 'mid-1',
            name: 'Midterm 1',
            position: 1,
            isActive: true,
            subjectIds: ['physics', 'chemistry'],
          },
        ],
      }),
    );
    expect(withCatalog.totals).toEqual({ attempts: 0, questions: 0, accuracy: 0 });
    expect(withCatalog.subjects).toHaveLength(2);
    expect(
      withCatalog.subjects.every(
        (row) =>
          row.attempts === 0 &&
          row.questions === 0 &&
          row.correct === 0 &&
          row.accuracy === 0 &&
          row.lastAttemptAt === null &&
          row.weakestConcept === null,
      ),
    ).toBe(true);
    expect(
      withCatalog.midterms.every((midterm) => midterm.attempts === 0 && midterm.accuracy === 0),
    ).toBe(true);
  });
});
