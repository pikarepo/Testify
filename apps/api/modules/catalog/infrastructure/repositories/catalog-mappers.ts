import type {
  CatalogChapter,
  CatalogQuestion,
  CatalogTopic,
  ChapterContent,
  ClassRoom,
  Id,
  Semester,
  Subject,
} from 'app-shared';
import { normalizeQuestionKind, nullableText, type QuestionKindValue } from '../question-kind';
import type {
  ChapterRow,
  ClassRow,
  ContentRow,
  QuestionRow,
  SemesterRow,
  SubjectRow,
  TopicRow,
} from './catalog-rows';

export function num(value: string | number | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function iso(value: Date | string): string {
  return new Date(value).toISOString();
}

export function toSemester(row: SemesterRow): Semester {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    isActive: row.is_active,
  };
}

export function toClass(row: ClassRow): ClassRoom {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    semesterId: row.semester_id,
    isActive: row.is_active,
  };
}

export function toSubject(row: SubjectRow): Subject {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    isActive: row.is_active,
  };
}

export function toChapter(row: ChapterRow): CatalogChapter {
  return {
    id: row.id,
    subjectId: row.subject_id,
    title: row.title,
    description: row.description,
    position: row.position,
    weightPercent: num(row.weight_percent),
  };
}

export function toTopic(row: TopicRow): CatalogTopic {
  return {
    id: row.id,
    chapterId: row.chapter_id,
    title: row.title,
    description: row.description,
    position: row.position,
    weightPercent: num(row.weight_percent),
  };
}

export function toQuestion(row: QuestionRow): CatalogQuestion {
  return {
    id: row.id,
    subjectId: row.subject_id,
    chapterId: row.chapter_id,
    topicId: row.topic_id,
    prompt: row.prompt,
    concept: row.concept,
    difficulty: row.difficulty,
    type: row.type,
    options: Array.isArray(row.options) ? row.options : [],
    correctOption: num(row.correct_option),
    position: row.position,
    questionKind: normalizeQuestionKind(row.question_kind),
    expectedAnswer: row.expected_answer ?? null,
    answerHint: row.answer_hint ?? null,
  } as CatalogQuestion;
}

/** Images are stored as links and ZIPs as pdfs; the mime type marks them. */
function resolveContentKind(row: ContentRow): ChapterContent['kind'] {
  if (row.kind === 'pdf' && row.mime_type === 'application/zip') return 'zip';
  if (row.kind === 'link' && row.mime_type?.startsWith('image/')) return 'image';
  return row.kind;
}

export function toContent(
  row: ContentRow,
): ChapterContent & { storagePath: string | null; uploadedBy: string | null } {
  return {
    id: row.id,
    chapterId: row.chapter_id,
    folderId: row.folder_id ?? null,
    title: row.title,
    kind: resolveContentKind(row),
    storagePath: row.storage_path,
    url: row.url,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes === null ? null : num(row.size_bytes),
    uploadedBy: row.uploaded_by,
    createdAt: iso(row.created_at),
  };
}

/** Question writes accept the DTO's nullable/optional answer fields. */
export interface QuestionWriteInput {
  subjectId: Id;
  chapterId: Id;
  topicId: Id;
  prompt: string;
  concept: string;
  difficulty: CatalogQuestion['difficulty'];
  type: CatalogQuestion['type'];
  questionKind?: unknown;
  expectedAnswer?: string | null;
  answerHint?: string | null;
  options?: string[] | null;
  correctOption?: number | null;
  position: number;
}

export type QuestionUpdateInput = Partial<Omit<QuestionWriteInput, 'subjectId'>>;

/** Stats rows returned by `catalog_question_stats` (with the 0018 grouping). */
export interface CatalogQuestionStatRow {
  topicId: Id;
  difficulty: string;
  type: string;
  questionKind: QuestionKindValue;
  count: number;
}

/** Bounded question reads; new filters are optional. */
export interface QuestionListScope {
  subjectId?: Id;
  subjectIds?: readonly string[];
  chapterIds?: readonly string[];
  chapterId?: Id;
  topicId?: Id;
  questionKinds?: readonly string[];
  types?: readonly string[] | string;
  difficultyMode?: string;
  limit?: number;
  offset?: number;
  includeTotal?: boolean;
}

/** Reads degrade to empty lists instead of failing a whole page. */
export async function softRead<T>(load: () => Promise<T[]>, label: string): Promise<T[]> {
  try {
    return await load();
  } catch (error) {
    console.warn(
      `[catalog] could not read ${label}:`,
      error instanceof Error ? error.message : error,
    );
    return [];
  }
}

/** Build the snake_case row shared by question create and update. */
export function questionRow(input: QuestionWriteInput): Record<string, unknown> {
  return {
    subject_id: input.subjectId,
    chapter_id: input.chapterId,
    topic_id: input.topicId,
    prompt: input.prompt,
    concept: input.concept,
    difficulty: input.difficulty,
    type: input.type,
    options: input.options ?? [],
    correct_option: input.correctOption ?? null,
    position: input.position,
    question_kind: normalizeQuestionKind(input.questionKind),
    expected_answer: nullableText(input.expectedAnswer),
    answer_hint: nullableText(input.answerHint),
  };
}
