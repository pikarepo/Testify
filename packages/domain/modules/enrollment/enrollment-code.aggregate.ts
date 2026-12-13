import type { enrollmentCodeType, Id, labelType, reasonType } from 'app-shared';
import {
  dateSchema,
  labelSchema,
  maxUsesSchema,
  validateDateRange,
  validateFutureDate,
  validateNonEmptyString,
  validateStringLength,
} from 'app-shared';
import { AggregateRoot } from '../../aggregate-root';
import { BadRequestError, ConflictError, ForbiddenError } from '../../errors/app-error';
import { EnrollmentCodeCreatedEvent } from './events/enrollment-code-created.event';
import { EnrollmentCodeDeactivatedEvent } from './events/enrollment-code-deactivated.event';
import { EnrollmentCodeUpdatedEvent } from './events/enrollment-code-updated.event';
import { EnrollmentCodeUsedEvent } from './events/enrollment-code-used.event';
import { EnrollmentCodeVO } from './value-objects/enrollment-code.vo';

/** One message for every failure, so a code cannot be probed for existence. */
export const INVALID_ENROLLMENT_CODE_MESSAGE =
  'That class enrollment code is not valid, has expired, or has reached its usage limit.';

const MAX_USES_LIMIT = 100_000;
const MAX_LABEL_LENGTH = 100;

export interface EnrollmentCodeState {
  id: Id;
  classId: Id;
  code: enrollmentCodeType;
  label: labelType;
  isActive: boolean;
  expiresAt: Date | null;
  maxUses: number | null;
  useCount: number;
  createdBy: Id | null;
  createdAt: Date;
  lastUsedAt: Date | null;
}

export interface CreateEnrollmentCodeInput {
  id: Id;
  classId: Id;
  code: string;
  label?: labelType;
  expiresAt?: Date | null;
  maxUses?: number | null;
  createdBy: Id;
}

export interface UpdateEnrollmentCodeInput {
  label?: labelType;
  expiresAt?: Date | null;
  maxUses?: number | null;
  isActive?: boolean;
}

function copyState(state: EnrollmentCodeState): EnrollmentCodeState {
  return {
    ...state,
    expiresAt: state.expiresAt ? new Date(state.expiresAt) : null,
    createdAt: new Date(state.createdAt),
    lastUsedAt: state.lastUsedAt ? new Date(state.lastUsedAt) : null,
  };
}

function requireId(value: Id, label: string): Id {
  if (!validateNonEmptyString(value)) {
    throw new BadRequestError(`A ${label} id is required.`);
  }
  return value.trim();
}

function checkMaxUses(value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const result = maxUsesSchema.safeParse(value);
  if (!result.success || result.data !== value) {
    throw new BadRequestError(`A use limit must be a whole number from 1 to ${MAX_USES_LIMIT}.`);
  }
  return value;
}

function parseDate(value: Date | null | undefined, label: string): Date | null {
  if (value === null || value === undefined) return null;
  if (!dateSchema.safeParse(value).success) {
    throw new BadRequestError(`${label} must be a valid date.`);
  }
  return new Date(value);
}

function readLabel(value: labelType | undefined): labelType {
  return (value ?? '').trim();
}

function assertLabelIsValid(label: labelType): void {
  if (!labelSchema.safeParse(label).success || !validateStringLength(label, 0, MAX_LABEL_LENGTH)) {
    throw new BadRequestError(`A label must be at most ${MAX_LABEL_LENGTH} characters.`);
  }
}

function trimmedReason(reason: reasonType | null): reasonType | null {
  if (!validateNonEmptyString(reason)) return null;
  return reason.trim();
}

/**
 * Class enrollment code aggregate. It owns the two limits the database also
 * enforces: an expiry time and a maximum number of uses.
 */
export class EnrollmentCodeAggregate extends AggregateRoot {
  private constructor(private state: EnrollmentCodeState) {
    super();
  }

  static create(
    input: CreateEnrollmentCodeInput,
    createdAt: Date = new Date(),
  ): EnrollmentCodeAggregate {
    const id = requireId(input.id, 'code');
    const classId = requireId(input.classId, 'class');
    const code = EnrollmentCodeVO.create(input.code).value;
    const label = readLabel(input.label);
    assertLabelIsValid(label);
    const maxUses = checkMaxUses(input.maxUses);
    const expiresAt = parseDate(input.expiresAt, 'The expiry time');
    if (expiresAt && !validateFutureDate(expiresAt, createdAt)) {
      throw new BadRequestError('Choose an expiry time in the future.');
    }

    const aggregate = new EnrollmentCodeAggregate({
      id,
      classId,
      code,
      label,
      isActive: true,
      expiresAt,
      maxUses,
      useCount: 0,
      createdBy: input.createdBy,
      createdAt: new Date(createdAt),
      lastUsedAt: null,
    });

    aggregate.raise(
      new EnrollmentCodeCreatedEvent(
        {
          codeId: id,
          classId,
          createdBy: input.createdBy,
          maxUses,
          expiresAt: expiresAt?.toISOString() ?? null,
          createdAt: createdAt.toISOString(),
        },
        createdAt,
      ),
    );

    return aggregate;
  }

  /** Stored codes are trusted: no validation and no event. */
  static rehydrate(state: EnrollmentCodeState): EnrollmentCodeAggregate {
    return new EnrollmentCodeAggregate(copyState(state));
  }

  get id(): Id {
    return this.state.id;
  }

  get classId(): Id {
    return this.state.classId;
  }

  get isActive(): boolean {
    return this.state.isActive;
  }

  get useCount(): number {
    return this.state.useCount;
  }

  /** Null means no limit. Never negative. */
  get remainingUses(): number | null {
    if (this.state.maxUses === null) return null;
    return Math.max(0, this.state.maxUses - this.state.useCount);
  }

  get snapshot(): EnrollmentCodeState {
    return copyState(this.state);
  }

  isExpired(now: Date = new Date()): boolean {
    if (this.state.expiresAt === null) return false;
    return validateDateRange(this.state.expiresAt, now, { allowEqual: true });
  }

  isExhausted(): boolean {
    return this.state.maxUses !== null && this.state.useCount >= this.state.maxUses;
  }

  /** A code works only while active, unexpired, and under its use limit. */
  isRedeemable(now: Date = new Date()): boolean {
    return this.state.isActive && !this.isExpired(now) && !this.isExhausted();
  }

  /** Throws one generic error, so callers cannot learn why a code failed. */
  assertRedeemable(now: Date = new Date()): void {
    if (!this.isRedeemable(now)) {
      throw new ForbiddenError(INVALID_ENROLLMENT_CODE_MESSAGE);
    }
  }

  /** Consumes one use and raises one event. */
  use(usedAt: Date = new Date()): number {
    this.assertRedeemable(usedAt);

    this.state = {
      ...this.state,
      useCount: this.state.useCount + 1,
      lastUsedAt: new Date(usedAt),
    };

    this.raise(
      new EnrollmentCodeUsedEvent(
        {
          codeId: this.state.id,
          classId: this.state.classId,
          useCount: this.state.useCount,
          maxUses: this.state.maxUses,
          usedAt: usedAt.toISOString(),
        },
        usedAt,
      ),
    );

    return this.state.useCount;
  }

  /** Turns the code off and raises one event. */
  deactivate(actorId: Id, reason: reasonType | null = null, at: Date = new Date()): void {
    if (!validateNonEmptyString(actorId)) {
      throw new BadRequestError('The administrator id is required.');
    }
    if (!this.state.isActive) {
      throw new ConflictError('This enrollment code is already inactive.');
    }

    this.state = { ...this.state, isActive: false };
    this.raise(
      new EnrollmentCodeDeactivatedEvent(
        {
          codeId: this.state.id,
          actorId: actorId.trim(),
          reason: trimmedReason(reason),
          deactivatedAt: at.toISOString(),
        },
        at,
      ),
    );
  }

  /**
   * Changes the label, expiry, use limit or active state. One call, one event.
   * A new limit cannot sit below the uses already spent.
   */
  update(input: UpdateEnrollmentCodeInput, actorId: Id, updatedAt: Date = new Date()): void {
    if (!validateNonEmptyString(actorId)) {
      throw new BadRequestError('The administrator id is required.');
    }

    const nextMaxUses =
      input.maxUses === undefined ? this.state.maxUses : checkMaxUses(input.maxUses);
    const limitBelowUseCount = nextMaxUses !== null && nextMaxUses < this.state.useCount;
    if (limitBelowUseCount) {
      throw new BadRequestError(
        `This code has already been used ${this.state.useCount} times; set a higher limit.`,
      );
    }

    const nextExpiresAt =
      input.expiresAt === undefined
        ? this.state.expiresAt
        : parseDate(input.expiresAt, 'The expiry time');

    const nextLabel = input.label === undefined ? this.state.label : readLabel(input.label);
    assertLabelIsValid(nextLabel);

    const nextActive = input.isActive === undefined ? this.state.isActive : input.isActive;
    const expiryInPast = nextExpiresAt !== null && !validateFutureDate(nextExpiresAt, updatedAt);
    if (expiryInPast && nextActive !== false) {
      throw new BadRequestError('An expiry in the past requires deactivating the code.');
    }

    this.state = {
      ...this.state,
      label: nextLabel,
      maxUses: nextMaxUses,
      expiresAt: nextExpiresAt,
      isActive: nextActive,
    };

    this.raise(
      new EnrollmentCodeUpdatedEvent(
        {
          codeId: this.state.id,
          actorId: actorId.trim(),
          label: this.state.label,
          maxUses: this.state.maxUses,
          expiresAt: this.state.expiresAt?.toISOString() ?? null,
          isActive: this.state.isActive,
          updatedAt: updatedAt.toISOString(),
        },
        updatedAt,
      ),
    );
  }

  /** Convenience wrapper around `update`. */
  reactivate(actorId: Id, at: Date = new Date()): void {
    this.update({ isActive: true }, actorId, at);
  }
}
