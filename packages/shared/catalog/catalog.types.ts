/** Catalog contracts shared by the API, React SDK and web admin UI. */

import type {
  DifficultyLevelValue,
  DifficultyModeValue,
  QuestionKindValue,
  QuestionTypeValue,
} from '../request-dtos/catalog';

export interface Semester {
  id: string;
  code: string;
  name: string;
  startsOn: string | null;
  endsOn: string | null;
  isActive: boolean;
}

export interface ClassRoom {
  id: string;
  code: string;
  name: string;
  semesterId: string;
  isActive: boolean;
}

export interface Subject {
  id: string;
  slug: string;
  name: string;
  description: string;
  isActive: boolean;
}

export interface CatalogChapter {
  id: string;
  subjectId: string;
  title: string;
  description: string;
  position: number;
  weightPercent: number;
  questionCount?: number;
}

export interface CatalogTopic {
  id: string;
  chapterId: string;
  title: string;
  description: string;
  position: number;
  weightPercent: number;
  questionCount?: number;
}

export interface CatalogQuestion {
  id: string;
  subjectId: string;
  chapterId: string;
  topicId: string;
  prompt: string;
  concept: string;
  difficulty: DifficultyLevelValue;
  /** Question style (not the answer format, which is `questionKind`). */
  type: QuestionTypeValue;
  /** Answer format. Required here; legacy rows are backfilled/defaulted to `mcq`. */
  questionKind: QuestionKindValue;
  /** Reference answer for short/long answers; unused (null) for MCQs. */
  expectedAnswer?: string | null;
  /** Optional hint shown while answering a text question. */
  answerHint?: string | null;
  options: string[];
  correctOption: number;
  position: number;
  imageUrl?: string | null;
  attachmentUrl?: string | null;
  attachmentTitle?: string | null;
}

export type ChapterContentKind = 'pdf' | 'image' | 'link' | 'note' | 'zip';

export interface ChapterContent {
  id: string;
  chapterId: string;
  title: string;
  kind: ChapterContentKind;
  url: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  createdAt: string;
}

/** A midterm exam period. Each mid owns its own subjects, chapters and quizzes. */
export interface Midterm {
  id: string;
  semesterId: string;
  code: string;
  name: string;
  position: number;
  isActive: boolean;
  subjectIds: string[];
  chapterIds: string[];
  createdAt: string;
  updatedAt: string;
}

/** An admin-created graded quiz targeted at a class or one student in it. */
export interface QuizAssignment {
  id: string;
  title: string;
  description: string;
  classId: string;
  /** Midterm this quiz belongs to. Legacy quizzes are backfilled to Mid 1. */
  midtermId: string | null;
  studentId: string | null;
  subjectId: string;
  chapterId: string | null;
  topicIds: string[];
  questionCount: number;
  /** Answer formats allowed when building this assignment (legacy quizzes: all/MCQ). */
  questionKinds?: QuestionKindValue[];
  /** Question styles allowed by this assignment; absent/null/empty means all styles. */
  types?: QuestionTypeValue[];
  /** Difficulty mix used by the quiz builder; legacy quizzes behave as `mixed`. */
  difficultyMode?: DifficultyModeValue;
  dueAt: string | null;
  isActive: boolean;
  /** Marked assignments count towards the student's assessment record. */
  isMarked: boolean;
  /** True targets the whole class; false targets `studentIds`. */
  targetAll: boolean;
  /** Explicit student targets when `targetAll` is false. */
  studentIds?: string[];
  /** Students may upload photographs/scans of a written paper. */
  paperUploadEnabled: boolean;
  /** Derived flag for clients; the hash itself never leaves the server. */
  requiresPassword?: boolean;
  /** Server-only. Always stripped from API responses. */
  accessPasswordHash?: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
  className?: string;
  midtermName?: string;
  studentName?: string;
  subjectName?: string;
}

/** A non-MCQ paper uploaded by a student, page by page. */
export interface PaperSubmissionPage {
  id: string;
  submissionId: string;
  storagePath: string;
  mimeType: string;
  sizeBytes: number;
  pageIndex: number;
  annotations: PaperAnnotations;
  annotatedAt: string | null;
  createdAt: string;
  /** Short-lived signed URL, when the API can mint one. */
  url: string | null;
}

export interface PaperSubmission {
  id: string;
  assignmentId: string;
  studentId: string;
  status: 'draft' | 'submitted';
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
  pages: PaperSubmissionPage[];
  /** Admin listings only; detail responses also carry `pages`. */
  studentName?: string;
  studentEmail?: string;
  pageCount?: number;
}

/** Normalised (0..1) freehand ink drawn over a page image. */
export interface PaperStroke {
  color: string;
  width: number;
  points: { x: number; y: number }[];
}

export interface PaperAnnotations {
  strokes: PaperStroke[];
}

export interface SubjectTree {
  subject: Subject;
  chapters: Array<
    CatalogChapter & {
      topics: CatalogTopic[];
      contents: ChapterContent[];
    }
  >;
}

export interface BlockedUsers {
  userIds: string[];
  updatedAt?: string;
}
