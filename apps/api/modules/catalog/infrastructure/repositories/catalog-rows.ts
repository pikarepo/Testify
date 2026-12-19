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

export interface SemesterRow {
  id: Id;
  code: string;
  name: string;
  starts_on: string | null;
  ends_on: string | null;
  is_active: boolean;
}

export interface ClassRow {
  id: Id;
  code: string;
  name: string;
  semester_id: string;
  is_active: boolean;
}

export interface SubjectRow {
  id: Id;
  slug: string;
  name: string;
  description: string;
  is_active: boolean;
}

export interface ChapterRow {
  id: Id;
  subject_id: string;
  title: string;
  description: string;
  position: number;
  weight_percent: string | number;
}

export interface TopicRow {
  id: Id;
  chapter_id: string;
  title: string;
  description: string;
  position: number;
  weight_percent: string | number;
}

export interface QuestionRow {
  id: Id;
  subject_id: string;
  chapter_id: string;
  topic_id: string;
  prompt: string;
  concept: string;
  difficulty: CatalogQuestion['difficulty'];
  type: CatalogQuestion['type'];
  options: string[] | null;
  correct_option: number | null;
  position: number;
  question_kind: string | null;
  expected_answer: string | null;
  answer_hint: string | null;
}

export interface ContentRow {
  id: Id;
  chapter_id: string;
  folder_id: string | null;
  title: string;
  kind: ChapterContent['kind'];
  storage_path: string | null;
  url: string | null;
  mime_type: string | null;
  size_bytes: number | string | null;
  uploaded_by: string | null;
  created_at: Date | string;
}

export const SEMESTER_COLUMNS = 'id, code, name, starts_on, ends_on, is_active';
export const CLASS_COLUMNS = 'id, code, name, semester_id, is_active';
export const SUBJECT_COLUMNS = 'id, slug, name, description, is_active';
export const CHAPTER_COLUMNS = 'id, subject_id, title, description, position, weight_percent';
export const TOPIC_COLUMNS = 'id, chapter_id, title, description, position, weight_percent';
export const QUESTION_COLUMNS =
  'id, subject_id, chapter_id, topic_id, prompt, concept, difficulty, type, options, correct_option, position, question_kind, expected_answer, answer_hint';
export const CONTENT_COLUMNS =
  'id, chapter_id, folder_id, title, kind, storage_path, url, mime_type, size_bytes, uploaded_by, created_at';

/** Row-level DTO helpers also need the shared camelCase domain types. */
export type {
  CatalogChapter,
  CatalogQuestion,
  CatalogTopic,
  ChapterContent,
  ClassRoom,
  Semester,
  Subject,
};
