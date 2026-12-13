import type { Id } from 'app-shared';
export interface TopicOption {
  id: Id;
  /** Full label from the API: `Chapter · Topic`. */
  name: string;
  questionCount?: number;
  weightPercent?: number;
}

export interface TopicGroup<T extends TopicOption = TopicOption> {
  chapter: string;
  topics: Array<T & { topicName: string }>;
}

export type TopicMode = 'practice' | 'test';

/** Answer formats supported by both setup flows. */
export const QUESTION_KIND_FILTERS = ['mcq', 'short_answer', 'long_answer'] as const;
export type QuestionKindFilter = (typeof QUESTION_KIND_FILTERS)[number];

export const QUESTION_KIND_LABELS: Record<QuestionKindFilter, string> = {
  mcq: 'MCQs',
  short_answer: 'Short Q/A',
  long_answer: 'Long Q/A',
};

export const DIFFICULTY_MODES = ['mixed', 'easy', 'moderate', 'difficult'] as const;
export type DifficultyModeFilter = (typeof DIFFICULTY_MODES)[number];

export interface QuizQueryFilters {
  /** Supports repeated `subjectId` params and comma-separated values. */
  subjectIds: Id[];
  chapterId: Id;
  midtermId: Id;
  topicIds: Id[];
  questionKinds: QuestionKindFilter[];
  difficultyMode: DifficultyModeFilter;
  /** Optional practice/test length from the URL; `0` means "not supplied". */
  count: number;
  assignmentId: Id;
}

export interface TopicFilter {
  /** `undefined` means no topic filter: a mixed set across every topic. */
  ids?: Id[];
  isAll: boolean;
  error?: string;
}

const TOPIC_SEPARATOR = ' · ';
/** Practice passes topic IDs as a 500-char query string (36-char UUID + comma). */
const PRACTICE_TOPIC_LIMIT = 13;
/** Graded attempt DTO caps each topic-id array at 30 entries. */
const TEST_TOPIC_LIMIT = 30;

/** Reads a query parameter that may be repeated and/or comma-separated. */
export function parseMultiParam(params: URLSearchParams, key: string): string[] {
  const values = params
    .getAll(key)
    .flatMap((value) => value.split(','))
    .map((value) => value.trim())
    .filter(Boolean);
  return [...new Set(values)];
}

export function normalizeQuestionKind(value: string): QuestionKindFilter | undefined {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  switch (normalized) {
    case 'mcq':
    case 'mcqs':
    case 'multiple':
    case 'multiple_choice':
    case 'objective':
      return 'mcq';
    case 'short':
    case 'short_answer':
    case 'short_answers':
    case 'short_q_a':
    case 'qa':
      return 'short_answer';
    case 'long':
    case 'essay':
    case 'long_answer':
    case 'long_answers':
      return 'long_answer';
    default:
      return undefined;
  }
}

/**
 * Shared parser for the deep links used by the dashboard, assignment list and
 * topic browser. Call from an effect/click handler (never during SSR).
 */
export function parseQuizQuery(search: string): QuizQueryFilters {
  const params = new URLSearchParams(search);
  const kindValues = [
    ...parseMultiParam(params, 'questionKinds'),
    ...parseMultiParam(params, 'questionKind'),
  ];
  const questionKinds = [
    ...new Set(
      kindValues
        .map(normalizeQuestionKind)
        .filter((value): value is QuestionKindFilter => Boolean(value)),
    ),
  ];
  const rawMode = (params.get('difficultyMode') ?? 'mixed').trim().toLowerCase();
  const difficultyMode = (DIFFICULTY_MODES as readonly string[]).includes(rawMode)
    ? (rawMode as DifficultyModeFilter)
    : 'mixed';
  const parsedCount = Number((params.get('count') ?? '').trim());
  const count = Number.isInteger(parsedCount) && parsedCount > 0 ? parsedCount : 0;

  return {
    subjectIds: parseMultiParam(params, 'subjectId'),
    chapterId: params.get('chapterId')?.trim() ?? '',
    midtermId: params.get('midtermId')?.trim() ?? '',
    topicIds: [
      ...parseMultiParam(params, 'topic'),
      ...parseMultiParam(params, 'topicIds'),
      ...parseMultiParam(params, 'categoryIds'),
    ],
    questionKinds,
    difficultyMode,
    count,
    assignmentId: params.get('assignmentId')?.trim() ?? '',
  };
}

export function splitTopicLabel(fullName: string): { chapter: string; topicName: string } {
  const index = fullName.indexOf(TOPIC_SEPARATOR);
  if (index === -1) return { chapter: 'Topics', topicName: fullName };
  return {
    chapter: fullName.slice(0, index).trim(),
    topicName: fullName.slice(index + TOPIC_SEPARATOR.length).trim() || fullName,
  };
}

export function groupTopicsByChapter<T extends TopicOption>(topics: T[]): TopicGroup<T>[] {
  const groups = new Map<string, TopicGroup<T>>();
  for (const topic of topics) {
    const { chapter, topicName } = splitTopicLabel(topic.name);
    const group = groups.get(chapter) ?? { chapter, topics: [] };
    group.topics.push({ ...topic, topicName });
    groups.set(chapter, group);
  }
  return [...groups.values()];
}

/**
 * Select-all is represented by an empty filter, never by a long list of IDs.
 * The API caps practice query strings at 500 chars and attempt bodies at 30
 * IDs, so partial selections beyond those limits get a clear UI error instead
 * of a generic 400.
 */
export function resolveTopicFilter(
  selected: string[],
  availableIds: Id[],
  mode: TopicMode,
): TopicFilter {
  const available = new Set(availableIds);
  const ids = selected.filter((id) => available.has(id));
  const isAll = ids.length === 0 || (availableIds.length > 0 && ids.length === availableIds.length);

  if (isAll) return { isAll: true };

  const limit = mode === 'practice' ? PRACTICE_TOPIC_LIMIT : TEST_TOPIC_LIMIT;
  if (ids.length > limit || (mode === 'practice' && ids.join(',').length > 500)) {
    return {
      ids: undefined,
      isAll: false,
      error:
        mode === 'practice'
          ? `Choose ${PRACTICE_TOPIC_LIMIT} topics or fewer, or choose all topics for one mixed practice set.`
          : `Choose ${TEST_TOPIC_LIMIT} topics or fewer, or choose all topics for one mixed paper.`,
    };
  }

  return { ids, isAll: false };
}
