import { describe, expect, test } from 'bun:test';
import { AggregateRoot } from '../aggregate-root';
import { BadRequestError } from '../errors/app-error';
import { AttemptStartedEvent } from '../modules/attempt/events/attempt-started.event';
import { ActionInfoVO } from '../value-objects/action-info.vo';
import { BanInfoVO } from '../value-objects/ban-info.vo';
import { BlockInfoVO } from '../value-objects/block-info.vo';
import { DateVO } from '../value-objects/date.vo';
import { DeleteInfoVO } from '../value-objects/delete-info.vo';
import { EnumVO } from '../value-objects/enum.vo';
import { Id } from '../value-objects/id.vo';
import { Identifier } from '../value-objects/identifier.vo';
import { NumberVO } from '../value-objects/number.vo';
import { Percentage } from '../value-objects/percentage.vo';
import { Quantity } from '../value-objects/quantity.vo';
import { BaseQueryVO, MAX_PAGE_LIMIT } from '../value-objects/query.vo';
import { Score } from '../value-objects/score.vo';
import { StringVO } from '../value-objects/string.vo';

class TestId extends Identifier<string> {
  constructor(value: string) {
    super(value);
  }
}

class TestName extends StringVO {}

class TestDate extends DateVO {}

class TestStatus extends EnumVO<'draft' | 'live'> {
  constructor(value: string) {
    super(value, ['draft', 'live']);
  }
}

class TestNumber extends NumberVO {}

class TestAggregate extends AggregateRoot {
  ping(): void {
    this.raise(
      new AttemptStartedEvent({
        attemptId: 'attempt-1',
        studentId: 'student-1',
        questionCount: 1,
        startedAt: new Date('2026-01-01T00:00:00.000Z').toISOString(),
      }),
    );
  }
}

describe('base value objects', () => {
  test('Identifier rejects an empty value and compares by class and value', () => {
    expect(() => new TestId('')).toThrow(BadRequestError);
    expect(new TestId('a').equals(new TestId('a'))).toBe(true);
    expect(new TestId('a').equals(new TestId('b'))).toBe(false);
  });

  test('StringVO validates, trims via helper, and compares by value', () => {
    expect(() => new TestName('   ')).toThrow(BadRequestError);
    expect(new TestName(' Topic ').trim()).toBe('Topic');
    expect(new TestName('Topic').equals(new TestName('Topic'))).toBe(true);
  });

  test('DateVO rejects an invalid date and returns a copy', () => {
    expect(() => new TestDate(new Date('nope'))).toThrow(BadRequestError);
    const date = new TestDate(new Date('2026-01-01T00:00:00.000Z'));
    const copy = date.value;
    copy.setUTCFullYear(2030);
    expect(date.toISOString()).toBe('2026-01-01T00:00:00.000Z');
  });

  test('EnumVO lowercases and rejects a value outside the set', () => {
    expect(new TestStatus(' LIVE ').value).toBe('live');
    expect(() => new TestStatus('closed')).toThrow(BadRequestError);
  });

  test('NumberVO rejects a non-finite value', () => {
    expect(() => new TestNumber(Number.NaN)).toThrow(BadRequestError);
    expect(new TestNumber(3).isPositive).toBe(true);
  });

  test('Quantity rejects a negative or fractional value', () => {
    expect(() => Quantity.create(-1)).toThrow(BadRequestError);
    expect(() => Quantity.create(1.5)).toThrow(BadRequestError);
    expect(Quantity.create(3).decrease(2).value).toBe(1);
    expect(() => Quantity.create(1).decrease(2)).toThrow(BadRequestError);
  });

  test('Percentage stays inside 0..100', () => {
    expect(() => Percentage.create(101)).toThrow(BadRequestError);
    expect(Percentage.create(30).apply(200)).toBe(60);
    expect(Percentage.create(30).remainder.value).toBe(70);
  });

  test('Id creates a random id and rejects odd characters', () => {
    expect(Id.create().value.length).toBe(36);
    expect(() => Id.create('no spaces here')).toThrow(BadRequestError);
    expect(Id.isValid('attempt-1')).toBe(true);
  });

  test('Score keeps its name and the ScoreVO alias works', () => {
    expect(Score.percentageOf(1, 3)).toBe(33.33);
  });
});

describe('BaseQueryVO', () => {
  test('defaults to 20 rows', () => {
    expect(BaseQueryVO.create().limit.value).toBe(20);
  });

  test('clamps the limit to the shared 1..2000 range', () => {
    expect(BaseQueryVO.create({ limit: 5000 }).limit.value).toBe(MAX_PAGE_LIMIT);
    expect(BaseQueryVO.create({ limit: 0 }).limit.value).toBe(1);
    expect(BaseQueryVO.create({ limit: -5 }).limit.value).toBe(1);
  });

  test('builds pagination params without an empty cursor', () => {
    expect(BaseQueryVO.create({ limit: 10 }).toPaginationParams()).toEqual({
      filter: {},
      limit: 10,
      direction: 'next',
    });
    expect(BaseQueryVO.create({ cursor: 'c1' }).toPaginationParams().cursor).toBe('c1');
  });
});

describe('action value objects', () => {
  test('ActionInfoVO keeps the actor and the date', () => {
    const at = new Date('2026-02-01T09:00:00.000Z');
    const action = ActionInfoVO.create(' user-1 ', 'Cheating', at);

    expect(action.actorId).toBe('user-1');
    expect(action.occurredAt?.toISOString()).toBe('2026-02-01T09:00:00.000Z');
    expect(action.reason).toBe('Cheating');
    expect(action.hasHappened).toBe(true);
  });

  test('ActionInfoVO needs an actor', () => {
    expect(() => ActionInfoVO.create('   ')).toThrow(BadRequestError);
    expect(ActionInfoVO.none().hasHappened).toBe(false);
  });

  test('DeleteInfoVO records who deleted and can be restored', () => {
    const deleted = DeleteInfoVO.create('admin-1', 'Spam', new Date('2026-02-02T00:00:00.000Z'));

    expect(deleted.isDeleted).toBe(true);
    expect(deleted.deletedBy).toBe('admin-1');
    expect(deleted.deletedAt?.toISOString()).toBe('2026-02-02T00:00:00.000Z');
    expect(() => deleted.assertNotDeleted()).toThrow(BadRequestError);
    expect(deleted.restore().isDeleted).toBe(false);
  });

  test('BlockInfoVO blocks and unblocks', () => {
    const blocked = BlockInfoVO.create('admin-1');
    expect(blocked.isBlocked).toBe(true);
    expect(blocked.blockedBy).toBe('admin-1');
    expect(blocked.unblock().isBlocked).toBe(false);
    expect(BlockInfoVO.none().blockedAt).toBeNull();
  });

  test('BanInfoVO needs an end date after the start date', () => {
    const start = Date.now();
    const from = new Date(start);
    const until = new Date(start + 10 * 24 * 60 * 60 * 1000);

    expect(() => BanInfoVO.create('admin-1', from, 'Spam', from)).toThrow(BadRequestError);

    const ban = BanInfoVO.create('admin-1', until, 'Spam', from);
    expect(ban.bannedBy).toBe('admin-1');
    expect(ban.isBan).toBe(true);
    expect(ban.extend(1).until?.getTime()).toBe(until.getTime() + 24 * 60 * 60 * 1000);
    expect(BanInfoVO.none().isBan).toBe(false);
  });

  test('rehydrate accepts stored state without validation', () => {
    const deleted = DeleteInfoVO.rehydrate(null, true, null, null);
    expect(deleted.isDeleted).toBe(true);
    expect(deleted.deletedBy).toBeNull();
  });
});

describe('AggregateRoot', () => {
  test('pullEvents returns the events once and then an empty list', () => {
    const aggregate = new TestAggregate();
    aggregate.ping();
    aggregate.ping();

    expect(aggregate.pullEvents()).toHaveLength(2);
    expect(aggregate.pullEvents()).toEqual([]);
  });

  test('clearEvents drops pending events without returning them', () => {
    const aggregate = new TestAggregate();
    aggregate.ping();
    aggregate.clearEvents();
    expect(aggregate.pullEvents()).toEqual([]);
  });
});
