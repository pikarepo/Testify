import { describe, expect, test } from 'bun:test';
import { BadRequestError, ConflictError, ForbiddenError } from '../errors/app-error';
import type { EnrollmentCodeState } from '../modules/enrollment/enrollment-code.aggregate';
import {
  EnrollmentCodeAggregate,
  INVALID_ENROLLMENT_CODE_MESSAGE,
} from '../modules/enrollment/enrollment-code.aggregate';
import { EnrollmentCodeVO } from '../modules/enrollment/value-objects/enrollment-code.vo';

const NOW = new Date('2026-04-01T09:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

const created = (overrides: { maxUses?: number | null; expiresAt?: Date | null } = {}) =>
  EnrollmentCodeAggregate.create(
    {
      id: 'code-1',
      classId: 'class-1',
      code: 'gq-abcd-efgh',
      label: ' Grade 10 ',
      createdBy: 'admin-1',
      maxUses: overrides.maxUses ?? null,
      expiresAt: overrides.expiresAt ?? null,
    },
    NOW,
  );

describe('EnrollmentCodeVO', () => {
  test('uppercases the code and drops spaces', () => {
    expect(EnrollmentCodeVO.create(' gq-abcd efgh ').value).toBe('GQ-ABCDEFGH');
  });

  test('rejects a short code, a bad character, and a very long code', () => {
    expect(() => EnrollmentCodeVO.create('AB-1')).toThrow(BadRequestError);
    expect(() => EnrollmentCodeVO.create('GQ_ABCD_EFGH')).toThrow(BadRequestError);
    expect(() => EnrollmentCodeVO.create(`GQ-${'A'.repeat(70)}`)).toThrow(BadRequestError);
  });

  test('rehydrate skips the checks', () => {
    expect(EnrollmentCodeVO.rehydrate('').value).toBe('');
  });
});

describe('EnrollmentCodeAggregate.create', () => {
  test('raises exactly one EnrollmentCodeCreatedEvent', () => {
    const code = created({ maxUses: 50 });
    const events = code.pullEvents();

    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe('enrollment.code.created');
    expect(events[0]?.payload).toEqual({
      codeId: 'code-1',
      classId: 'class-1',
      createdBy: 'admin-1',
      maxUses: 50,
      expiresAt: null,
      createdAt: '2026-04-01T09:00:00.000Z',
    });
    expect(code.pullEvents()).toEqual([]);
  });

  test('needs an id and a class, and refuses a past expiry', () => {
    expect(() =>
      EnrollmentCodeAggregate.create(
        { id: '', classId: 'class-1', code: 'GQ-ABCDEFGH', createdBy: 'admin-1' },
        NOW,
      ),
    ).toThrow(BadRequestError);
    expect(() =>
      EnrollmentCodeAggregate.create(
        { id: 'c', classId: '', code: 'GQ-ABCDEFGH', createdBy: 'admin-1' },
        NOW,
      ),
    ).toThrow(BadRequestError);
    expect(() => created({ expiresAt: new Date(NOW.getTime() - DAY) })).toThrow(BadRequestError);
  });

  test('refuses a use limit outside 1..100000', () => {
    expect(() => created({ maxUses: 0 })).toThrow(BadRequestError);
    expect(() => created({ maxUses: 100_001 })).toThrow(BadRequestError);
    expect(() => created({ maxUses: 1.5 })).toThrow(BadRequestError);
  });
});

describe('EnrollmentCodeAggregate.rehydrate', () => {
  test('accepts odd stored state and raises no event', () => {
    const stored: EnrollmentCodeState = {
      id: '',
      classId: '',
      code: '',
      label: '',
      isActive: false,
      expiresAt: null,
      maxUses: -3,
      useCount: 99,
      createdBy: null,
      createdAt: new Date('bad date'),
      lastUsedAt: null,
    };

    const code = EnrollmentCodeAggregate.rehydrate(stored);

    expect(code.snapshot.useCount).toBe(99);
    expect(code.pullEvents()).toEqual([]);
  });
});

describe('EnrollmentCodeAggregate.use', () => {
  test('counts a use and raises one EnrollmentCodeUsedEvent', () => {
    const code = created();
    code.pullEvents();

    expect(code.use(NOW)).toBe(1);

    const events = code.pullEvents();
    expect(events).toHaveLength(1);
    expect(events[0]?.payload).toEqual({
      codeId: 'code-1',
      classId: 'class-1',
      useCount: 1,
      maxUses: null,
      usedAt: '2026-04-01T09:00:00.000Z',
    });
    expect(code.snapshot.lastUsedAt?.toISOString()).toBe('2026-04-01T09:00:00.000Z');
  });

  test('stops at the use limit', () => {
    const code = created({ maxUses: 2 });
    code.use(NOW);
    code.use(NOW);

    expect(code.isExhausted()).toBe(true);
    expect(code.remainingUses).toBe(0);
    expect(() => code.use(NOW)).toThrow(ForbiddenError);
  });

  test('stops after the expiry time', () => {
    const code = created({ expiresAt: new Date(NOW.getTime() + DAY) });
    expect(code.isExpired(new Date(NOW.getTime() + DAY))).toBe(true);
    expect(() => code.use(new Date(NOW.getTime() + DAY))).toThrow(ForbiddenError);
  });

  test('stops when the admin turned it off', () => {
    const code = created();
    code.deactivate('admin-1', 'Term ended', NOW);
    expect(code.isRedeemable(NOW)).toBe(false);
    expect(() => code.use(NOW)).toThrow(ForbiddenError);
  });

  test('every failure uses the same message', () => {
    const code = created({ maxUses: 1 });
    code.use(NOW);
    const error = (() => {
      try {
        code.use(NOW);
      } catch (cause) {
        return cause as Error;
      }
      return null;
    })();

    expect(error?.message).toBe(INVALID_ENROLLMENT_CODE_MESSAGE);
  });

  test('remainingUses is null when there is no limit', () => {
    expect(created().remainingUses).toBeNull();
    expect(created({ maxUses: 5 }).remainingUses).toBe(5);
  });
});

describe('EnrollmentCodeAggregate.deactivate', () => {
  test('turns the code off and raises one event', () => {
    const code = created();
    code.pullEvents();

    code.deactivate(' admin-1 ', 'Term ended', NOW);

    expect(code.isActive).toBe(false);
    const events = code.pullEvents();
    expect(events).toHaveLength(1);
    expect(events[0]?.payload).toEqual({
      codeId: 'code-1',
      actorId: 'admin-1',
      reason: 'Term ended',
      deactivatedAt: '2026-04-01T09:00:00.000Z',
    });
  });

  test('cannot deactivate twice and needs an actor', () => {
    const code = created();
    expect(() => code.deactivate('')).toThrow(BadRequestError);
    code.deactivate('admin-1');
    expect(() => code.deactivate('admin-1')).toThrow(ConflictError);
  });
});

describe('EnrollmentCodeAggregate.update', () => {
  test('changes limits and raises one event', () => {
    const code = created({ maxUses: 3 });
    code.use(NOW);
    code.pullEvents();

    code.update({ maxUses: 10, label: 'New label' }, 'admin-1', NOW);

    const events = code.pullEvents();
    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe('enrollment.code.updated');
    expect(events[0]?.payload).toMatchObject({
      codeId: 'code-1',
      actorId: 'admin-1',
      label: 'New label',
      maxUses: 10,
      isActive: true,
    });
  });

  test('a new limit cannot sit below the uses already spent', () => {
    const code = created({ maxUses: 5 });
    code.use(NOW);
    code.use(NOW);

    expect(() => code.update({ maxUses: 1 }, 'admin-1', NOW)).toThrow(BadRequestError);
  });

  test('an expiry in the past needs the code to be off', () => {
    const code = created();
    const past = new Date(NOW.getTime() - DAY);

    expect(() => code.update({ expiresAt: past }, 'admin-1', NOW)).toThrow(BadRequestError);
    expect(() => code.update({ expiresAt: past, isActive: false }, 'admin-1', NOW)).not.toThrow();
  });

  test('reactivate turns the code back on', () => {
    const code = created();
    code.deactivate('admin-1', null, NOW);

    code.reactivate('admin-1', NOW);

    expect(code.isActive).toBe(true);
  });

  test('the snapshot is a copy', () => {
    const code = created();
    const snapshot = code.snapshot;
    snapshot.useCount = 500;
    expect(code.useCount).toBe(0);
  });
});
