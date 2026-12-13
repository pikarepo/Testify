import { describe, expect, test } from 'bun:test';
import { BadRequestError, ConflictError, NotFoundError } from '../errors/app-error';
import type { CatalogChapterState } from '../modules/catalog/catalog-chapter.aggregate';
import { CatalogChapterAggregate } from '../modules/catalog/catalog-chapter.aggregate';
import { CatalogPosition } from '../modules/catalog/value-objects/catalog-position.vo';
import { CatalogTitle } from '../modules/catalog/value-objects/catalog-title.vo';
import { CatalogWeight } from '../modules/catalog/value-objects/catalog-weight.vo';

const created = () =>
  CatalogChapterAggregate.create(
    {
      id: 'chapter-1',
      subjectId: 'subject-1',
      title: 'Current electricity',
      description: 'Charge, current and resistance.',
      position: 2,
      weightPercent: 40,
    },
    new Date('2026-03-01T09:00:00.000Z'),
  );

describe('catalog value objects', () => {
  test('CatalogTitle trims and rejects a short or long title', () => {
    expect(CatalogTitle.create('  Ohm law  ').value).toBe('Ohm law');
    expect(() => CatalogTitle.create('a')).toThrow(BadRequestError);
    expect(CatalogTitle.create('x'.repeat(151)).length).toBe(151);
    expect(() => CatalogTitle.create('x'.repeat(161))).toThrow(BadRequestError);
    expect(CatalogTitle.rehydrate('x'.repeat(151)).length).toBe(151);
  });

  test('CatalogWeight stays between 0 and 100', () => {
    expect(CatalogWeight.create(100).value).toBe(100);
    expect(() => CatalogWeight.create(-1)).toThrow(BadRequestError);
    expect(() => CatalogWeight.create(101)).toThrow(BadRequestError);
    expect(CatalogWeight.rehydrate(500).value).toBe(500);
    expect(CatalogWeight.create(0).isZero).toBe(true);
  });

  test('CatalogPosition needs a whole number of zero or more', () => {
    expect(CatalogPosition.create(0).value).toBe(0);
    expect(() => CatalogPosition.create(-1)).toThrow(BadRequestError);
    expect(() => CatalogPosition.create(1.5)).toThrow(BadRequestError);
  });
});

describe('CatalogChapterAggregate.create', () => {
  test('raises exactly one ChapterCreatedEvent', () => {
    const chapter = created();
    const events = chapter.pullEvents();

    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe('catalog.chapter.created');
    expect(events[0]?.payload).toEqual({
      chapterId: 'chapter-1',
      subjectId: 'subject-1',
      title: 'Current electricity',
      position: 2,
      weightPercent: 40,
      createdAt: '2026-03-01T09:00:00.000Z',
    });
    expect(chapter.pullEvents()).toEqual([]);
  });

  test('rejects a missing id, a missing subject, and a bad weight', () => {
    expect(() =>
      CatalogChapterAggregate.create({ id: '', subjectId: 's', title: 'Topic' }),
    ).toThrow(BadRequestError);
    expect(() =>
      CatalogChapterAggregate.create({ id: 'c', subjectId: '', title: 'Topic' }),
    ).toThrow(BadRequestError);
    expect(() =>
      CatalogChapterAggregate.create({
        id: 'c',
        subjectId: 's',
        title: 'Topic',
        weightPercent: 101,
      }),
    ).toThrow(BadRequestError);
  });
});

describe('CatalogChapterAggregate.rehydrate', () => {
  test('accepts odd stored state and raises no event', () => {
    const stored: CatalogChapterState = {
      id: '',
      subjectId: 'subject-1',
      title: '',
      description: '',
      position: -5,
      weightPercent: 900,
      topics: [
        {
          id: 't1',
          chapterId: '',
          title: '',
          description: '',
          position: -1,
          weightPercent: 500,
        },
      ],
    };

    const chapter = CatalogChapterAggregate.rehydrate(stored);

    expect(chapter.topicCount).toBe(1);
    expect(chapter.pullEvents()).toEqual([]);
    expect(chapter.snapshot.topics[0]?.weightPercent).toBe(500);
  });

  test('the snapshot is a copy', () => {
    const chapter = created();
    const snapshot = chapter.snapshot;
    snapshot.topics.push({
      id: 'x',
      chapterId: 'chapter-1',
      title: 'x',
      description: '',
      position: 0,
      weightPercent: 0,
    });

    expect(chapter.topicCount).toBe(0);
  });
});

describe('CatalogChapterAggregate.addTopic', () => {
  test('adds a topic and raises one TopicAddedEvent', () => {
    const chapter = created();
    chapter.pullEvents();

    chapter.addTopic(
      { id: 'topic-1', title: ' Ohm law ', weightPercent: 25, questionCount: 12 },
      new Date('2026-03-02T09:00:00.000Z'),
    );

    const events = chapter.pullEvents();
    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe('catalog.topic.added');
    expect(events[0]?.payload).toEqual({
      chapterId: 'chapter-1',
      topicId: 'topic-1',
      title: 'Ohm law',
      position: 0,
      weightPercent: 25,
      addedAt: '2026-03-02T09:00:00.000Z',
    });
    expect(chapter.topics[0]?.questionCount).toBe(12);
  });

  test('rejects a duplicate id, a duplicate title, and a used position', () => {
    const chapter = created();
    chapter.addTopic({ id: 't1', title: 'Ohm law' });

    expect(() => chapter.addTopic({ id: 't1', title: 'Power' })).toThrow(ConflictError);
    expect(() => chapter.addTopic({ id: 't2', title: ' ohm   LAW ' })).toThrow(ConflictError);
    expect(() => chapter.addTopic({ id: 't3', title: 'Power', position: 0 })).toThrow(
      ConflictError,
    );
  });

  test('rejects a negative question count and a weight above 100', () => {
    const chapter = created();
    expect(() => chapter.addTopic({ id: 't1', title: 'Ohm law', questionCount: -1 })).toThrow(
      BadRequestError,
    );
    expect(() => chapter.addTopic({ id: 't2', title: 'Power', weightPercent: 120 })).toThrow(
      BadRequestError,
    );
  });

  test('appends at the next free position and keeps display order', () => {
    const chapter = created();
    chapter.addTopic({ id: 't1', title: 'Ohm law' });
    chapter.addTopic({ id: 't2', title: 'Power' });
    chapter.addTopic({ id: 't3', title: 'Resistance', position: 5 });

    expect(chapter.topics.map((topic) => topic.id)).toEqual(['t1', 't2', 't3']);
    expect(chapter.topics.map((topic) => topic.position)).toEqual([0, 1, 5]);
  });
});

describe('CatalogChapterAggregate.removeTopic', () => {
  test('removes a topic and raises one TopicRemovedEvent', () => {
    const chapter = created();
    chapter.addTopic({ id: 't1', title: 'Ohm law' });
    chapter.pullEvents();

    chapter.removeTopic('t1', new Date('2026-03-03T09:00:00.000Z'));

    const events = chapter.pullEvents();
    expect(events).toHaveLength(1);
    expect(events[0]?.payload).toEqual({
      chapterId: 'chapter-1',
      topicId: 't1',
      title: 'Ohm law',
      removedAt: '2026-03-03T09:00:00.000Z',
    });
    expect(chapter.topicCount).toBe(0);
  });

  test('rejects an unknown topic', () => {
    expect(() => created().removeTopic('missing')).toThrow(NotFoundError);
  });
});

describe('CatalogChapterAggregate.rename', () => {
  test('renames once and raises one ChapterRenamedEvent', () => {
    const chapter = created();
    chapter.pullEvents();

    chapter.rename(' Electricity ', new Date('2026-03-04T09:00:00.000Z'));

    expect(chapter.title).toBe('Electricity');
    const events = chapter.pullEvents();
    expect(events).toHaveLength(1);
    expect(events[0]?.payload).toEqual({
      chapterId: 'chapter-1',
      previousTitle: 'Current electricity',
      title: 'Electricity',
      renamedAt: '2026-03-04T09:00:00.000Z',
    });
  });

  test('the same title changes nothing and raises nothing', () => {
    const chapter = created();
    chapter.pullEvents();

    chapter.rename('Current electricity');

    expect(chapter.pullEvents()).toEqual([]);
  });
});

describe('CatalogChapterAggregate totals', () => {
  test('totalQuestionCount sums the topics', () => {
    const chapter = created();
    chapter.addTopic({ id: 't1', title: 'Ohm law', questionCount: 10 });
    chapter.addTopic({ id: 't2', title: 'Power', questionCount: 5 });
    chapter.addTopic({ id: 't3', title: 'Resistance' });

    expect(chapter.topicCount).toBe(3);
    expect(chapter.totalQuestionCount).toBe(15);
  });
});
