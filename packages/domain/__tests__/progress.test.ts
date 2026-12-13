import { describe, expect, test } from 'bun:test';
import type { AttemptSummary, ResponseFact } from 'app-shared';
import type { ProgressInputs } from '../modules/progress/progress.aggregate';
import { ProgressAggregate } from '../modules/progress/progress.aggregate';

const subjects = [
  { id: 'physics', name: 'Physics' },
  { id: 'chemistry', name: 'Chemistry' },
  { id: 'biology', name: 'Biology' },
];

const topics = [
  { id: 'topic-p1', subjectId: 'physics' },
  { id: 'topic-c1', subjectId: 'chemistry' },
];

const midterms = [
  { id: 'mid-1', name: 'Midterm 1', position: 1, isActive: true, subjectIds: ['physics'] },
  {
    id: 'mid-2',
    name: 'Midterm 2',
    position: 2,
    isActive: true,
    subjectIds: ['physics', 'chemistry'],
  },
  {
    id: 'mid-3',
    name: 'Midterm 3',
    position: 3,
    isActive: false,
    subjectIds: ['physics', 'chemistry', 'biology'],
  },
];

function attempt(id: string, overrides: Partial<AttemptSummary> = {}): AttemptSummary {
  return {
    id,
    studentId: 'student-1',
    status: 'submitted',
    questionCount: 4,
    correctCount: 2,
    wrongCount: 2,
    unansweredCount: 0,
    percentage: 50,
    startedAt: '2026-01-02T10:00:00.000Z',
    submittedAt: '2026-01-02T10:20:00.000Z',
    durationSeconds: 1_200,
    ...overrides,
  };
}

function response(
  id: string,
  attemptId: string,
  overrides: Partial<ResponseFact> = {},
): ResponseFact {
  return {
    attemptId,
    studentId: 'student-1',
    questionId: id,
    categoryId: 'topic-p1',
    concept: 'kinematics',
    difficulty: 'moderate',
    isCorrect: true,
    timeSpentSeconds: 30,
    submittedAt: '2026-01-02T10:20:00.000Z',
    ...overrides,
  };
}

function input(overrides: Partial<ProgressInputs> = {}): ProgressInputs {
  return { attempts: [], responses: [], midterms, subjects, topics, ...overrides };
}

describe('ProgressAggregate.studentProgress', () => {
  test('selects the highest-position active midterm with subject scope', () => {
    const report = ProgressAggregate.from(input()).studentProgress();

    expect(report.currentMidtermId).toBe('mid-2');
    expect(report.currentMidtermName).toBe('Midterm 2');
    expect(report.midterms.map((midterm) => midterm.current)).toEqual([false, true, false]);
    expect(report.midterms.map((midterm) => midterm.midtermId)).toEqual([
      'mid-1',
      'mid-2',
      'mid-3',
    ]);
  });

  test('breaks position ties by latest name and id, and falls back to an unscoped active midterm', () => {
    const tied = ProgressAggregate.from(
      input({
        midterms: [
          { id: 'mid-a', name: 'Mid A', position: 2, isActive: true, subjectIds: ['physics'] },
          { id: 'mid-b', name: 'Mid B', position: 2, isActive: true, subjectIds: ['chemistry'] },
        ],
      }),
    ).studentProgress();
    expect(tied.currentMidtermId).toBe('mid-b');

    const unscoped = ProgressAggregate.from(
      input({
        midterms: [
          { id: 'mid-low', name: 'Low', position: 0, isActive: true, subjectIds: [] },
          { id: 'mid-high', name: 'High', position: 9, isActive: false, subjectIds: ['physics'] },
        ],
      }),
    ).studentProgress();
    expect(unscoped.currentMidtermId).toBe('mid-low');

    const none = ProgressAggregate.from(
      input({ midterms: [{ ...midterms[1]!, isActive: false }] }),
    ).studentProgress();
    expect(none.currentMidtermId).toBeNull();
    expect(none.currentMidtermName).toBeNull();
    expect(none.midterms[0]?.current).toBe(false);
  });

  test('reports every current-midterm subject, including zero-progress ones, with accuracy math', () => {
    const report = ProgressAggregate.from(
      input({
        attempts: [attempt('a1', { midtermId: 'mid-2', subjectId: 'physics' })],
        responses: [
          response('q1', 'a1'),
          response('q2', 'a1', { isCorrect: false }),
          response('q3', 'a1', { categoryId: 'topic-c1', concept: 'moles' }),
          response('q4', 'a1', {
            categoryId: 'topic-c1',
            concept: 'moles',
            isCorrect: false,
            gradingStatus: 'pending_review',
            awardedMarks: 0,
          }),
        ],
      }),
    ).studentProgress();

    const current = report.midterms.find((midterm) => midterm.current)!;
    expect(current.subjects.map((row) => row.subjectId)).toEqual(['physics', 'chemistry']);
    expect(current.subjects[0]).toMatchObject({
      subjectName: 'Physics',
      attempts: 1,
      questions: 2,
      correct: 1,
      accuracy: 50,
      lastAttemptAt: '2026-01-02T10:20:00.000Z',
      weakestConcept: 'kinematics',
    });
    expect(current.subjects[1]).toMatchObject({
      subjectName: 'Chemistry',
      attempts: 1,
      questions: 1,
      correct: 1,
      accuracy: 100,
      weakestConcept: 'moles',
    });
    expect(current.attempts).toBe(1);
    expect(current.accuracy).toBe(66.67);

    const biology = report.subjects.find((row) => row.subjectId === 'biology')!;
    expect(biology).toMatchObject({
      subjectName: 'Biology',
      attempts: 0,
      questions: 0,
      correct: 0,
      accuracy: 0,
      lastAttemptAt: null,
      weakestConcept: null,
    });
    expect(report.subjects).toHaveLength(3);
    expect(report.totals).toEqual({ attempts: 1, questions: 3, accuracy: 66.67 });
  });

  test('excludes voided and in-progress attempts and their responses', () => {
    const report = ProgressAggregate.from(
      input({
        attempts: [
          attempt('active', { midtermId: 'mid-2', subjectId: 'physics' }),
          attempt('voided', {
            midtermId: 'mid-2',
            subjectId: 'physics',
            voidedAt: '2026-01-02T10:30:00.000Z',
          }),
          attempt('draft', { status: 'in_progress', midtermId: 'mid-2', subjectId: 'physics' }),
        ],
        responses: [
          response('q1', 'active'),
          response('q2', 'voided', { isCorrect: false }),
          response('q3', 'draft', { isCorrect: false }),
        ],
      }),
    ).studentProgress();

    expect(report.totals).toEqual({ attempts: 1, questions: 1, accuracy: 100 });
    expect(report.subjects[0]).toMatchObject({ attempts: 1, questions: 1, correct: 1 });
    expect(report.midterms[1]?.attempts).toBe(1);
    expect(report.midterms[1]?.accuracy).toBe(100);
  });

  test('maps topic ids to subjects and falls back to the attempt subject', () => {
    const report = ProgressAggregate.from(
      input({
        attempts: [
          attempt('a1', { midtermId: 'mid-2' }),
          attempt('a2', { midtermId: 'mid-2', subjectId: 'physics' }),
        ],
        responses: [
          response('q1', 'a1', { categoryId: 'topic-c1', concept: 'moles' }),
          response('q2', 'a2', { categoryId: 'legacy-category', concept: 'energy' }),
        ],
      }),
    ).studentProgress();

    const physics = report.subjects.find((row) => row.subjectId === 'physics')!;
    const chemistry = report.subjects.find((row) => row.subjectId === 'chemistry')!;
    expect(chemistry).toMatchObject({ questions: 1, correct: 1, subjectName: 'Chemistry' });
    expect(physics).toMatchObject({ questions: 1, correct: 1, subjectName: 'Physics' });
    expect(report.totals.questions).toBe(2);
  });

  test('assigns attempts without a midterm id via the subjects their responses belong to', () => {
    const report = ProgressAggregate.from(
      input({
        attempts: [attempt('a1', { subjectId: 'physics' })],
        responses: [response('q1', 'a1', { categoryId: 'topic-c1', concept: 'moles' })],
      }),
    ).studentProgress();

    expect(report.midterms.find((midterm) => midterm.midtermId === 'mid-1')?.attempts).toBe(0);
    expect(report.midterms.find((midterm) => midterm.midtermId === 'mid-2')?.attempts).toBe(1);
    expect(report.midterms.find((midterm) => midterm.midtermId === 'mid-3')?.attempts).toBe(1);
  });
});
