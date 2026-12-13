import { describe, expect, test } from 'bun:test';
import { BadRequestError, ConflictError } from '../errors/app-error';
import type {
  CreateAssignmentInput,
  QuizAssignmentState,
} from '../modules/catalog/quiz-assignment.aggregate';
import { QuizAssignmentAggregate } from '../modules/catalog/quiz-assignment.aggregate';
import { AttemptLimit, MAX_QUIZ_ATTEMPTS } from '../modules/catalog/value-objects/attempt-limit.vo';

const NOW = new Date('2026-05-01T09:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

const quizInput = (overrides: Partial<CreateAssignmentInput> = {}): CreateAssignmentInput => ({
  id: 'assignment-1',
  assignmentType: 'quiz',
  title: 'Ohm law quiz',
  classId: 'class-1',
  subjectId: 'subject-1',
  questionCount: 10,
  maxAttempts: 3,
  dueAt: new Date(NOW.getTime() + 7 * DAY),
  createdBy: 'admin-1',
  ...overrides,
});

const fileInput = (overrides: Partial<CreateAssignmentInput> = {}): CreateAssignmentInput => ({
  id: 'assignment-2',
  assignmentType: 'file_assignment',
  title: 'Lab report',
  classId: 'class-1',
  subjectId: 'subject-1',
  dueAt: new Date(NOW.getTime() + 3 * DAY),
  createdBy: 'admin-1',
  ...overrides,
});

describe('AttemptLimit', () => {
  test('accepts 1 to 50', () => {
    expect(AttemptLimit.create(1).value).toBe(1);
    expect(AttemptLimit.create(MAX_QUIZ_ATTEMPTS).value).toBe(MAX_QUIZ_ATTEMPTS);
  });

  test('rejects 0, 51, and a fraction', () => {
    expect(() => AttemptLimit.create(0)).toThrow(BadRequestError);
    expect(() => AttemptLimit.create(51)).toThrow(BadRequestError);
    expect(() => AttemptLimit.create(1.5)).toThrow(BadRequestError);
  });

  test('rehydrate skips the range check', () => {
    expect(AttemptLimit.rehydrate(500).value).toBe(500);
  });
});

describe('QuizAssignmentAggregate.create (quiz)', () => {
  test('raises exactly one AssignmentCreatedEvent', () => {
    const assignment = QuizAssignmentAggregate.create(quizInput(), NOW);
    const events = assignment.pullEvents();

    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe('catalog.assignment.created');
    expect(events[0]?.payload).toEqual({
      assignmentId: 'assignment-1',
      assignmentType: 'quiz',
      classId: 'class-1',
      createdBy: 'admin-1',
      questionCount: 10,
      maxAttempts: 3,
      dueAt: new Date(NOW.getTime() + 7 * DAY).toISOString(),
      createdAt: NOW.toISOString(),
    });
    expect(assignment.pullEvents()).toEqual([]);
  });

  test('maxAttempts null means the global policy applies', () => {
    const assignment = QuizAssignmentAggregate.create(quizInput({ maxAttempts: null }), NOW);
    expect(assignment.attemptsPerStudent).toBeNull();
  });

  test('rejects a bad question count and a bad attempt limit', () => {
    expect(() => QuizAssignmentAggregate.create(quizInput({ questionCount: 0 }), NOW)).toThrow(
      BadRequestError,
    );
    expect(() => QuizAssignmentAggregate.create(quizInput({ questionCount: 201 }), NOW)).toThrow(
      BadRequestError,
    );
    expect(() => QuizAssignmentAggregate.create(quizInput({ maxAttempts: 0 }), NOW)).toThrow(
      BadRequestError,
    );
    expect(() => QuizAssignmentAggregate.create(quizInput({ maxAttempts: 51 }), NOW)).toThrow(
      BadRequestError,
    );
  });

  test('needs an id, a class, a subject, and a creator', () => {
    expect(() => QuizAssignmentAggregate.create(quizInput({ id: '' }), NOW)).toThrow(
      BadRequestError,
    );
    expect(() => QuizAssignmentAggregate.create(quizInput({ classId: '' }), NOW)).toThrow(
      BadRequestError,
    );
    expect(() => QuizAssignmentAggregate.create(quizInput({ subjectId: '' }), NOW)).toThrow(
      BadRequestError,
    );
    expect(() => QuizAssignmentAggregate.create(quizInput({ createdBy: '' }), NOW)).toThrow(
      BadRequestError,
    );
  });
});

describe('QuizAssignmentAggregate.create (file assignment)', () => {
  test('holds no questions and no attempts', () => {
    const assignment = QuizAssignmentAggregate.create(fileInput(), NOW);

    expect(assignment.isFileAssignment).toBe(true);
    expect(assignment.snapshot.questionCount).toBe(0);
    expect(assignment.attemptsPerStudent).toBeNull();
    expect(assignment.remainingAttempts(0)).toBe(0);
  });

  test('needs a deadline in the future', () => {
    expect(() => QuizAssignmentAggregate.create(fileInput({ dueAt: null }), NOW)).toThrow(
      BadRequestError,
    );
    expect(() =>
      QuizAssignmentAggregate.create(fileInput({ dueAt: new Date(NOW.getTime() - DAY) }), NOW),
    ).toThrow(BadRequestError);
  });

  test('refuses a quiz attempt limit and paper uploads', () => {
    expect(() => QuizAssignmentAggregate.create(fileInput({ maxAttempts: 3 }), NOW)).toThrow(
      BadRequestError,
    );

    const assignment = QuizAssignmentAggregate.create(fileInput({ paperUploadEnabled: true }), NOW);
    expect(assignment.snapshot.paperUploadEnabled).toBe(false);
  });
});

describe('QuizAssignmentAggregate targeting', () => {
  test('a class-wide assignment cannot name students', () => {
    expect(() =>
      QuizAssignmentAggregate.create(quizInput({ targetAll: true, studentIds: ['s1'] }), NOW),
    ).toThrow(BadRequestError);
  });

  test('a targeted assignment needs at least one student', () => {
    expect(() =>
      QuizAssignmentAggregate.create(quizInput({ targetAll: false, studentIds: [] }), NOW),
    ).toThrow(BadRequestError);
  });

  test('duplicate student ids collapse to one', () => {
    const assignment = QuizAssignmentAggregate.create(
      quizInput({ targetAll: false, studentIds: ['s1', 's1', 's2'] }),
      NOW,
    );
    expect(assignment.targetStudentIds).toEqual(['s1', 's2']);
  });

  test('a targeted assignment can be closed and still keep its targets', () => {
    const assignment = QuizAssignmentAggregate.create(
      quizInput({ targetAll: false, studentIds: ['s1'] }),
      NOW,
    );
    assignment.deactivate('admin-1', NOW);
    expect(assignment.targetStudentIds).toEqual(['s1']);
  });
});

describe('QuizAssignmentAggregate open state', () => {
  test('is open before the deadline and closed after it', () => {
    const assignment = QuizAssignmentAggregate.create(quizInput(), NOW);
    const dueAt = assignment.dueAt!;

    expect(assignment.isOpen(NOW)).toBe(true);
    expect(assignment.isExpired(new Date(dueAt.getTime() + 1000))).toBe(true);
    expect(() => assignment.assertOpen(new Date(dueAt.getTime() + 1000))).toThrow(ConflictError);
  });

  test('a deactivated assignment refuses work', () => {
    const assignment = QuizAssignmentAggregate.create(quizInput(), NOW);
    assignment.deactivate('admin-1', NOW);

    expect(() => assignment.assertOpen(NOW)).toThrow(ConflictError);
  });

  test('a file assignment has no quiz attempts', () => {
    const assignment = QuizAssignmentAggregate.create(fileInput(), NOW);
    expect(() => assignment.assertAttemptAllowed(0, NOW)).toThrow(ConflictError);
  });
});

describe('QuizAssignmentAggregate attempts', () => {
  test('remainingAttempts follows the teacher limit', () => {
    const assignment = QuizAssignmentAggregate.create(quizInput({ maxAttempts: 3 }), NOW);

    expect(assignment.remainingAttempts(0)).toBe(3);
    expect(assignment.remainingAttempts(2)).toBe(1);
    expect(assignment.remainingAttempts(3)).toBe(0);
    expect(assignment.remainingAttempts(9)).toBe(0);
  });

  test('assertAttemptAllowed stops at the limit and names it', () => {
    const assignment = QuizAssignmentAggregate.create(quizInput({ maxAttempts: 2 }), NOW);

    expect(() => assignment.assertAttemptAllowed(1, NOW)).not.toThrow();
    expect(() => assignment.assertAttemptAllowed(2, NOW)).toThrow(
      'You have used all 2 attempts for this quiz.',
    );
  });

  test('without a teacher limit any count is allowed', () => {
    const assignment = QuizAssignmentAggregate.create(quizInput({ maxAttempts: null }), NOW);
    expect(() => assignment.assertAttemptAllowed(99, NOW)).not.toThrow();
    expect(assignment.remainingAttempts(99)).toBeNull();
  });
});

describe('QuizAssignmentAggregate.deactivate', () => {
  test('raises one event and refuses a second call', () => {
    const assignment = QuizAssignmentAggregate.create(quizInput(), NOW);
    assignment.pullEvents();

    assignment.deactivate(' admin-1 ', NOW);

    const events = assignment.pullEvents();
    expect(events).toHaveLength(1);
    expect(events[0]?.payload).toEqual({
      assignmentId: 'assignment-1',
      actorId: 'admin-1',
      deactivatedAt: NOW.toISOString(),
    });
    expect(() => assignment.deactivate('admin-1', NOW)).toThrow(ConflictError);
  });
});

describe('QuizAssignmentAggregate.changeDueAt', () => {
  test('raises one event when the deadline moves', () => {
    const assignment = QuizAssignmentAggregate.create(quizInput(), NOW);
    assignment.pullEvents();
    const next = new Date(NOW.getTime() + 10 * DAY);

    assignment.changeDueAt(next, 'admin-1', NOW);

    const events = assignment.pullEvents();
    expect(events).toHaveLength(1);
    expect(events[0]?.payload).toMatchObject({
      assignmentId: 'assignment-1',
      actorId: 'admin-1',
      dueAt: next.toISOString(),
      changedAt: NOW.toISOString(),
    });
  });

  test('the same deadline changes nothing', () => {
    const assignment = QuizAssignmentAggregate.create(quizInput(), NOW);
    assignment.pullEvents();

    assignment.changeDueAt(assignment.dueAt, 'admin-1', NOW);

    expect(assignment.pullEvents()).toEqual([]);
  });

  test('a quiz can clear its deadline', () => {
    const assignment = QuizAssignmentAggregate.create(quizInput(), NOW);
    assignment.changeDueAt(null, 'admin-1', NOW);
    expect(assignment.dueAt).toBeNull();
  });

  test('a file assignment must keep a future deadline', () => {
    const assignment = QuizAssignmentAggregate.create(fileInput(), NOW);

    expect(() => assignment.changeDueAt(null, 'admin-1', NOW)).toThrow(BadRequestError);
    expect(() => assignment.changeDueAt(new Date(NOW.getTime() - DAY), 'admin-1', NOW)).toThrow(
      BadRequestError,
    );
  });
});

describe('QuizAssignmentAggregate.rehydrate', () => {
  test('accepts odd stored state and raises no event', () => {
    const stored: QuizAssignmentState = {
      id: '',
      assignmentType: 'file_assignment',
      title: '',
      description: '',
      classId: '',
      subjectId: '',
      midtermId: null,
      chapterId: null,
      topicIds: [],
      questionCount: 0,
      maxAttempts: 99,
      dueAt: null,
      isActive: true,
      isMarked: false,
      paperUploadEnabled: true,
      targetAll: true,
      studentIds: [],
      createdBy: null,
      createdAt: new Date('bad date'),
      updatedAt: new Date('bad date'),
    };

    const assignment = QuizAssignmentAggregate.rehydrate(stored);

    expect(assignment.attemptsPerStudent).toBe(99);
    expect(assignment.isExpired(NOW)).toBe(false);
    expect(assignment.pullEvents()).toEqual([]);
  });

  test('the snapshot copies the id lists', () => {
    const assignment = QuizAssignmentAggregate.create(
      quizInput({ targetAll: false, studentIds: ['s1'] }),
      NOW,
    );
    const snapshot = assignment.snapshot;
    snapshot.studentIds.push('s2');

    expect(assignment.targetStudentIds).toEqual(['s1']);
  });
});
