import type { descriptionType, Id, titleType } from 'app-shared';
import {
  dateSchema,
  findDuplicateIndexes,
  positiveQuantitySchema,
  questionCountSchema,
  validateArrayLimits,
  validateFutureDate,
  validateNonEmptyString,
  validatePastDate,
} from 'app-shared';
import type { AssignmentType } from 'app-shared/literals';
import { AggregateRoot } from '../../aggregate-root';
import { BadRequestError, ConflictError } from '../../errors/app-error';
import { AssignmentCreatedEvent } from './events/assignment-created.event';
import { AssignmentDeactivatedEvent } from './events/assignment-deactivated.event';
import { AssignmentDueDateChangedEvent } from './events/assignment-due-date-changed.event';
import { AttemptLimit } from './value-objects/attempt-limit.vo';
import { CatalogTitle } from './value-objects/catalog-title.vo';

const MIN_QUESTIONS = 1;
const MAX_QUESTIONS = 200;
const MAX_STUDENT_TARGETS = 500;

export interface QuizAssignmentState {
  id: Id;
  assignmentType: AssignmentType;
  title: titleType;
  description: descriptionType;
  classId: Id;
  subjectId: Id;
  midtermId: Id | null;
  chapterId: Id | null;
  topicIds: Id[];
  /** 0 for a file assignment, which holds no questions. */
  questionCount: number;
  /** Quiz only; null means the global exam policy applies. */
  maxAttempts: number | null;
  dueAt: Date | null;
  isActive: boolean;
  isMarked: boolean;
  paperUploadEnabled: boolean;
  targetAll: boolean;
  studentIds: Id[];
  createdBy: Id | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateAssignmentInput {
  id: Id;
  assignmentType: AssignmentType;
  title: titleType;
  description?: descriptionType;
  classId: Id;
  subjectId: Id;
  midtermId?: Id | null;
  chapterId?: Id | null;
  topicIds?: Id[];
  questionCount?: number;
  maxAttempts?: number | null;
  dueAt?: Date | null;
  isMarked?: boolean;
  paperUploadEnabled?: boolean;
  targetAll?: boolean;
  studentIds?: Id[];
  createdBy: Id;
}

function copyState(state: QuizAssignmentState): QuizAssignmentState {
  return {
    ...state,
    topicIds: [...state.topicIds],
    studentIds: [...state.studentIds],
    dueAt: state.dueAt ? new Date(state.dueAt) : null,
    createdAt: new Date(state.createdAt),
    updatedAt: new Date(state.updatedAt),
  };
}

function requireId(value: Id, label: string): Id {
  if (!validateNonEmptyString(value)) {
    throw new BadRequestError(`A ${label} id is required.`);
  }
  return value.trim();
}

function parseDate(value: Date | null | undefined, label: string): Date | null {
  if (value === null || value === undefined) return null;
  if (!dateSchema.safeParse(value).success) {
    throw new BadRequestError(`${label} must be a valid date.`);
  }
  return new Date(value);
}

function assignableAttemptLimit(value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  return AttemptLimit.create(value).value;
}

function optionalId(value: Id | null | undefined, label: string): Id | null {
  if (!value) return null;
  return requireId(value, label);
}

function uniqueIds(values: Id[] | undefined, label: string): Id[] {
  if (!values) return [];
  const cleaned = values.map((value) => requireId(value, label));
  const duplicateIndexes = new Set(findDuplicateIndexes(cleaned, (value) => value));
  return cleaned.filter((_, index) => !duplicateIndexes.has(index));
}

/**
 * One assignment row, with the rules of both jobs it can do:
 * - `quiz`: timed questions from the bank, with an attempt limit per student.
 * - `file_assignment`: a teacher file and one student file before the deadline.
 */
export class QuizAssignmentAggregate extends AggregateRoot {
  private constructor(private state: QuizAssignmentState) {
    super();
  }

  static create(
    input: CreateAssignmentInput,
    createdAt: Date = new Date(),
  ): QuizAssignmentAggregate {
    const id = requireId(input.id, 'assignment');
    const classId = requireId(input.classId, 'class');
    const subjectId = requireId(input.subjectId, 'subject');
    const createdBy = requireId(input.createdBy, 'creator');
    const title = CatalogTitle.create(input.title).value;

    if (input.assignmentType !== 'quiz' && input.assignmentType !== 'file_assignment') {
      throw new BadRequestError('An assignment must be a quiz or a file assignment.');
    }
    const isFile = input.assignmentType === 'file_assignment';

    const dueAt = parseDate(input.dueAt, 'The deadline');
    if (isFile && !dueAt) {
      throw new BadRequestError('A file assignment needs a deadline.');
    }
    if (isFile && dueAt && !validateFutureDate(dueAt, createdAt)) {
      throw new BadRequestError('Choose a deadline in the future.');
    }

    let maxAttempts: number | null = null;
    let questionCount = 0;
    let paperUploadEnabled = false;
    if (isFile) {
      const fileHasQuizAttempts = input.maxAttempts !== null && input.maxAttempts !== undefined;
      if (fileHasQuizAttempts) {
        throw new BadRequestError('A file assignment has no quiz attempts.');
      }
    } else {
      maxAttempts = assignableAttemptLimit(input.maxAttempts);
      questionCount = input.questionCount ?? 0;
      const countResult = questionCountSchema.safeParse(questionCount);
      const countIsValid = countResult.success && countResult.data === questionCount;
      if (!countIsValid) {
        throw new BadRequestError(`A quiz needs ${MIN_QUESTIONS} to ${MAX_QUESTIONS} questions.`);
      }
      paperUploadEnabled = input.paperUploadEnabled ?? false;
    }

    const targetAll = input.targetAll ?? true;
    const studentIds = uniqueIds(input.studentIds, 'student');
    if (targetAll) {
      if (!validateArrayLimits(studentIds, { max: 0 })) {
        throw new BadRequestError('A class-wide assignment cannot also name students.');
      }
    } else {
      if (!validateArrayLimits(studentIds, { min: 1 })) {
        throw new BadRequestError('Name at least one student for a targeted assignment.');
      }
      if (!validateArrayLimits(studentIds, { max: MAX_STUDENT_TARGETS })) {
        throw new BadRequestError(
          `An assignment can target at most ${MAX_STUDENT_TARGETS} students.`,
        );
      }
    }

    const aggregate = new QuizAssignmentAggregate({
      id,
      assignmentType: input.assignmentType,
      title,
      description: (input.description ?? '').trim(),
      classId,
      subjectId,
      midtermId: optionalId(input.midtermId, 'midterm'),
      chapterId: optionalId(input.chapterId, 'chapter'),
      topicIds: uniqueIds(input.topicIds, 'topic'),
      questionCount,
      maxAttempts,
      dueAt,
      isActive: true,
      isMarked: input.isMarked ?? false,
      paperUploadEnabled,
      targetAll,
      studentIds: targetAll ? [] : studentIds,
      createdBy,
      createdAt: new Date(createdAt),
      updatedAt: new Date(createdAt),
    });

    aggregate.raise(
      new AssignmentCreatedEvent(
        {
          assignmentId: id,
          assignmentType: input.assignmentType,
          classId,
          createdBy,
          questionCount,
          maxAttempts,
          dueAt: dueAt?.toISOString() ?? null,
          createdAt: createdAt.toISOString(),
        },
        createdAt,
      ),
    );

    return aggregate;
  }

  /** Stored rows are trusted: no validation and no event. */
  static rehydrate(state: QuizAssignmentState): QuizAssignmentAggregate {
    return new QuizAssignmentAggregate(copyState(state));
  }

  get id(): Id {
    return this.state.id;
  }

  get assignmentType(): AssignmentType {
    return this.state.assignmentType;
  }

  get isFileAssignment(): boolean {
    return this.state.assignmentType === 'file_assignment';
  }

  get isActive(): boolean {
    return this.state.isActive;
  }

  get dueAt(): Date | null {
    return this.state.dueAt ? new Date(this.state.dueAt) : null;
  }

  /** Quiz only. Null means the global exam policy sets the limit. */
  get attemptsPerStudent(): number | null {
    return this.state.maxAttempts;
  }

  get targetStudentIds(): Id[] {
    return [...this.state.studentIds];
  }

  get snapshot(): QuizAssignmentState {
    return copyState(this.state);
  }

  isExpired(now: Date = new Date()): boolean {
    return this.state.dueAt !== null && validatePastDate(this.state.dueAt, now);
  }

  /** True while the assignment is on and before its deadline. */
  isOpen(now: Date = new Date()): boolean {
    return this.state.isActive && !this.isExpired(now);
  }

  /** Throws when the assignment takes no more work. */
  assertOpen(now: Date = new Date()): void {
    if (!this.state.isActive) {
      throw new ConflictError('This assignment is closed.');
    }
    const expired = this.isExpired(now);
    if (expired) {
      if (this.isFileAssignment) {
        throw new ConflictError('The deadline for this assignment has passed.');
      }
      throw new ConflictError('The deadline for this quiz has passed.');
    }
  }

  /**
   * Tries a student has left. Null means the quiz uses the global policy;
   * a file assignment always returns 0 because it has no attempts.
   */
  remainingAttempts(used: number): number | null {
    if (this.isFileAssignment) return 0;
    if (!positiveQuantitySchema.safeParse(used).success) {
      throw new BadRequestError('The used attempt count must be zero or more.');
    }
    if (this.state.maxAttempts === null) return null;
    return Math.max(0, this.state.maxAttempts - used);
  }

  /** Throws when this student may not start another try. */
  assertAttemptAllowed(used: number, now: Date = new Date()): void {
    if (this.isFileAssignment) {
      throw new ConflictError('A file assignment has no quiz attempts.');
    }
    this.assertOpen(now);
    const limit = this.state.maxAttempts;
    if (limit !== null && used >= limit) {
      throw new ConflictError(`You have used all ${limit} attempts for this quiz.`);
    }
  }

  /** Turns the assignment off and raises one event. */
  deactivate(actorId: Id, at: Date = new Date()): void {
    const actor = requireId(actorId, 'administrator');
    if (!this.state.isActive) {
      throw new ConflictError('This assignment is already closed.');
    }

    this.state = { ...this.state, isActive: false, updatedAt: new Date(at) };
    this.raise(
      new AssignmentDeactivatedEvent(
        { assignmentId: this.state.id, actorId: actor, deactivatedAt: at.toISOString() },
        at,
      ),
    );
  }

  /** Moves the deadline. A file assignment must keep a future deadline. */
  changeDueAt(dueAt: Date | null, actorId: Id, at: Date = new Date()): void {
    const actor = requireId(actorId, 'administrator');
    const next = parseDate(dueAt, 'The deadline');

    if (this.isFileAssignment) {
      if (!next) {
        throw new BadRequestError('A file assignment needs a deadline.');
      }
      if (!validateFutureDate(next, at)) {
        throw new BadRequestError('Choose a deadline in the future.');
      }
    }

    const previous = this.state.dueAt;
    const previousTime = previous?.getTime() ?? null;
    const nextTime = next?.getTime() ?? null;
    if (previousTime === nextTime) return;

    this.state = { ...this.state, dueAt: next, updatedAt: new Date(at) };
    this.raise(
      new AssignmentDueDateChangedEvent(
        {
          assignmentId: this.state.id,
          actorId: actor,
          previousDueAt: previous?.toISOString() ?? null,
          dueAt: next?.toISOString() ?? null,
          changedAt: at.toISOString(),
        },
        at,
      ),
    );
  }
}
