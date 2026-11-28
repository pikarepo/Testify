/** Catalog contracts shared by the API, React SDK and web admin UI. */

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
  difficulty: 'easy' | 'moderate' | 'difficult';
  type: 'conceptual' | 'scenario' | 'application' | 'analytical';
  options: string[];
  correctOption: number;
  position: number;
  imageUrl?: string | null;
  attachmentUrl?: string | null;
  attachmentTitle?: string | null;
}

export type ChapterContentKind = 'pdf' | 'image' | 'link' | 'note';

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
  dueAt: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
  className?: string;
  midtermName?: string;
  studentName?: string;
  subjectName?: string;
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
