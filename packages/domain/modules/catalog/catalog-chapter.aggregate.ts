import type { Id, longDescriptionType, titleType } from 'app-shared';
import {
  canonicalTextKey,
  findDuplicateIndexes,
  positiveQuantitySchema,
  validateArrayLimits,
  validateNonEmptyString,
} from 'app-shared';
import { AggregateRoot } from '../../aggregate-root';
import { BadRequestError, ConflictError, NotFoundError } from '../../errors/app-error';
import { ChapterCreatedEvent } from './events/chapter-created.event';
import { ChapterRenamedEvent } from './events/chapter-renamed.event';
import { TopicAddedEvent } from './events/topic-added.event';
import { TopicRemovedEvent } from './events/topic-removed.event';
import { CatalogPosition } from './value-objects/catalog-position.vo';
import { CatalogTitle } from './value-objects/catalog-title.vo';
import { CatalogWeight } from './value-objects/catalog-weight.vo';

/** One topic inside a chapter. */
export interface CatalogTopicState {
  id: Id;
  chapterId: Id;
  title: titleType;
  description: longDescriptionType;
  position: number;
  weightPercent: number;
  questionCount?: number;
}

/** Stored state of one chapter, topics included. */
export interface CatalogChapterState {
  id: Id;
  subjectId: Id;
  title: titleType;
  description: longDescriptionType;
  position: number;
  weightPercent: number;
  questionCount?: number;
  topics: CatalogTopicState[];
}

export interface CreateChapterInput {
  id: Id;
  subjectId: Id;
  title: titleType;
  description?: longDescriptionType;
  position?: number;
  weightPercent?: number;
}

export interface AddTopicInput {
  id: Id;
  title: titleType;
  description?: longDescriptionType;
  position?: number;
  weightPercent?: number;
  questionCount?: number;
}

const MAX_TOPICS = 500;

/** Case and spacing do not make two topics different. Uses the shared canonical key. */
function titleKey(title: titleType): string {
  return canonicalTextKey(title);
}

function copyTopic(topic: CatalogTopicState): CatalogTopicState {
  return { ...topic };
}

function copyState(state: CatalogChapterState): CatalogChapterState {
  const copiedTopics: CatalogTopicState[] = [];
  for (const topic of state.topics) {
    copiedTopics.push(copyTopic(topic));
  }
  return { ...state, topics: copiedTopics };
}

function topicIds(topics: readonly CatalogTopicState[]): Id[] {
  const ids: Id[] = [];
  for (const topic of topics) {
    ids.push(topic.id);
  }
  return ids;
}

function topicTitleKeys(topics: readonly CatalogTopicState[]): string[] {
  const keys: string[] = [];
  for (const topic of topics) {
    keys.push(titleKey(topic.title));
  }
  return keys;
}

function topicPositions(topics: readonly CatalogTopicState[]): number[] {
  const positions: number[] = [];
  for (const topic of topics) {
    positions.push(topic.position);
  }
  return positions;
}

function clashes(existing: readonly unknown[], candidate: unknown): boolean {
  const combined: unknown[] = [];
  for (const value of existing) {
    combined.push(value);
  }
  combined.push(candidate);
  return findDuplicateIndexes(combined, (value) => value).length > 0;
}

function sortedTopics(topics: readonly CatalogTopicState[]): CatalogTopicState[] {
  const copies: CatalogTopicState[] = [];
  for (const topic of topics) {
    copies.push(copyTopic(topic));
  }
  copies.sort((a, b) => a.position - b.position);
  return copies;
}

function maxPosition(topics: readonly CatalogTopicState[]): number {
  let highest = topics[0]?.position ?? 0;
  for (const topic of topics) {
    if (topic.position > highest) highest = topic.position;
  }
  return highest;
}

function assertId(value: Id, label: string): Id {
  if (!validateNonEmptyString(value)) {
    throw new BadRequestError(`A ${label} id is required.`);
  }
  return value.trim();
}

/**
 * Chapter aggregate. A chapter owns its topics: their order, their weights, and
 * the rule that one chapter never holds two topics with the same title.
 */
export class CatalogChapterAggregate extends AggregateRoot {
  private constructor(private state: CatalogChapterState) {
    super();
  }

  static create(input: CreateChapterInput, createdAt: Date = new Date()): CatalogChapterAggregate {
    const id = assertId(input.id, 'chapter');
    const subjectId = assertId(input.subjectId, 'subject');
    const title = CatalogTitle.create(input.title).value;
    const position = CatalogPosition.create(input.position ?? 0).value;
    const weight = CatalogWeight.create(input.weightPercent ?? 0).value;

    const chapter = new CatalogChapterAggregate({
      id,
      subjectId,
      title,
      description: (input.description ?? '').trim(),
      position,
      weightPercent: weight,
      questionCount: 0,
      topics: [],
    });

    chapter.raise(
      new ChapterCreatedEvent(
        {
          chapterId: id,
          subjectId,
          title,
          position,
          weightPercent: weight,
          createdAt: createdAt.toISOString(),
        },
        createdAt,
      ),
    );

    return chapter;
  }

  /** Stored chapters are trusted: no validation and no event. */
  static rehydrate(state: CatalogChapterState): CatalogChapterAggregate {
    return new CatalogChapterAggregate(copyState(state));
  }

  get id(): Id {
    return this.state.id;
  }

  get subjectId(): Id {
    return this.state.subjectId;
  }

  get title(): titleType {
    return this.state.title;
  }

  get topicCount(): number {
    return this.state.topics.length;
  }

  /** Questions across all topics. Missing counts count as 0. */
  get totalQuestionCount(): number {
    return this.state.topics.reduce((sum, topic) => sum + (topic.questionCount ?? 0), 0);
  }

  /** Topics in display order. The array is a copy. */
  get topics(): CatalogTopicState[] {
    return sortedTopics(this.state.topics);
  }

  get snapshot(): CatalogChapterState {
    return copyState(this.state);
  }

  /** Renames the chapter and raises one event. */
  rename(title: titleType, renamedAt: Date = new Date()): void {
    const next = CatalogTitle.create(title).value;
    if (next === this.state.title) return;

    const previousTitle = this.state.title;
    this.state = { ...this.state, title: next };
    this.raise(
      new ChapterRenamedEvent(
        {
          chapterId: this.state.id,
          previousTitle,
          title: next,
          renamedAt: renamedAt.toISOString(),
        },
        renamedAt,
      ),
    );
  }

  /** Adds one topic and raises one event. */
  addTopic(input: AddTopicInput, addedAt: Date = new Date()): CatalogTopicState {
    if (!validateArrayLimits(this.state.topics, { max: MAX_TOPICS - 1 })) {
      throw new ConflictError(`A chapter can hold at most ${MAX_TOPICS} topics.`);
    }

    const id = assertId(input.id, 'topic');
    const idAlreadyUsed = clashes(topicIds(this.state.topics), id);
    if (idAlreadyUsed) {
      throw new ConflictError('This chapter already has a topic with that id.');
    }

    const title = CatalogTitle.create(input.title).value;
    const key = titleKey(title);
    const titleAlreadyUsed = clashes(topicTitleKeys(this.state.topics), key);
    if (titleAlreadyUsed) {
      throw new ConflictError('This chapter already has a topic with that title.');
    }

    const requestedPosition = input.position ?? this.nextPosition();
    const position = CatalogPosition.create(requestedPosition).value;
    const positionAlreadyUsed = clashes(topicPositions(this.state.topics), position);
    if (positionAlreadyUsed) {
      throw new ConflictError('Another topic in this chapter already uses that position.');
    }

    const weightPercent = CatalogWeight.create(input.weightPercent ?? 0).value;
    const questionCount = input.questionCount ?? 0;
    if (!positiveQuantitySchema.safeParse(questionCount).success) {
      throw new BadRequestError('A question count must be a whole number of zero or more.');
    }

    const topic: CatalogTopicState = {
      id,
      chapterId: this.state.id,
      title,
      description: (input.description ?? '').trim(),
      position,
      weightPercent,
      questionCount,
    };

    this.state = { ...this.state, topics: [...this.state.topics, topic] };
    this.raise(
      new TopicAddedEvent(
        {
          chapterId: this.state.id,
          topicId: id,
          title,
          position,
          weightPercent,
          addedAt: addedAt.toISOString(),
        },
        addedAt,
      ),
    );

    return copyTopic(topic);
  }

  /** Removes one topic and raises one event. Other positions stay as they are. */
  removeTopic(topicId: Id, removedAt: Date = new Date()): CatalogTopicState {
    const target = this.state.topics.find((topic) => topic.id === topicId);
    if (!target) {
      throw new NotFoundError('This chapter has no such topic.');
    }

    this.state = {
      ...this.state,
      topics: this.state.topics.filter((topic) => topic.id !== topicId),
    };
    this.raise(
      new TopicRemovedEvent(
        {
          chapterId: this.state.id,
          topicId: target.id,
          title: target.title,
          removedAt: removedAt.toISOString(),
        },
        removedAt,
      ),
    );

    return copyTopic(target);
  }

  /** First free position at the end of the list. */
  private nextPosition(): number {
    if (!validateArrayLimits(this.state.topics, { min: 1 })) return 0;
    return maxPosition(this.state.topics) + 1;
  }
}
