export interface TopicOption {
  id: string;
  /** Full label from the API: `Chapter · Topic`. */
  name: string;
  questionCount?: number;
  weightPercent?: number;
}

export interface TopicGroup<T extends TopicOption = TopicOption> {
  chapter: string;
  topics: Array<T & { topicName: string }>;
}

export type TopicMode = "practice" | "test";

export interface TopicFilter {
  /** `undefined` means no topic filter: a mixed set across every topic. */
  ids?: string[];
  isAll: boolean;
  error?: string;
}

const TOPIC_SEPARATOR = " · ";
/** Practice passes topic IDs as a 500-char query string (36-char UUID + comma). */
const PRACTICE_TOPIC_LIMIT = 13;
/** Graded attempt DTO caps each topic-id array at 30 entries. */
const TEST_TOPIC_LIMIT = 30;

export function splitTopicLabel(fullName: string): { chapter: string; topicName: string } {
  const index = fullName.indexOf(TOPIC_SEPARATOR);
  if (index === -1) return { chapter: "Topics", topicName: fullName };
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
  availableIds: string[],
  mode: TopicMode,
): TopicFilter {
  const available = new Set(availableIds);
  const ids = selected.filter((id) => available.has(id));
  const isAll =
    ids.length === 0 || (availableIds.length > 0 && ids.length === availableIds.length);

  if (isAll) return { isAll: true };

  const limit = mode === "practice" ? PRACTICE_TOPIC_LIMIT : TEST_TOPIC_LIMIT;
  if (ids.length > limit || (mode === "practice" && ids.join(",").length > 500)) {
    return {
      ids: undefined,
      isAll: false,
      error:
        mode === "practice"
          ? `Choose ${PRACTICE_TOPIC_LIMIT} topics or fewer, or choose all topics for one mixed practice set.`
          : `Choose ${TEST_TOPIC_LIMIT} topics or fewer, or choose all topics for one mixed paper.`,
    };
  }

  return { ids, isAll: false };
}
