import type {
  answerHintType,
  codeType,
  conceptType,
  dateTimeType,
  descriptionType,
  expectedAnswerType,
  Id,
  longDescriptionType,
  nameType,
  optionIndexType,
  optionsType,
  positionType,
  promptType,
  slugType,
  titleType,
  urlInputType,
} from '../../dtos';
import type { AssignmentType, ChapterContentKind } from '../../literals';
import type {
  DifficultyLevelValue,
  DifficultyModeValue,
  QuestionKindValue,
  QuestionTypeValue,
} from '../../request-dtos/catalog';

export interface Semester {
  id: Id;
  code: codeType;
  name: nameType;
  startsOn: string | null;
  endsOn: string | null;
  isActive: boolean;
}

export interface ClassRoom {
  id: Id;
  code: codeType;
  name: nameType;
  semesterId: Id;
  isActive: boolean;
}

export interface Subject {
  id: Id;
  slug: slugType;
  name: nameType;
  description: descriptionType;
  isActive: boolean;
}

export interface CatalogChapter {
  id: Id;
  subjectId: Id;
  title: titleType;
  description: longDescriptionType;
  position: positionType;
  weightPercent: number;
  questionCount?: number;
}

export interface CatalogTopic {
  id: Id;
  chapterId: Id;
  title: titleType;
  description: longDescriptionType;
  position: positionType;
  weightPercent: number;
  questionCount?: number;
}

export interface CatalogQuestion {
  id: Id;
  subjectId: Id;
  chapterId: Id;
  topicId: Id;
  prompt: promptType;
  concept: conceptType;
  difficulty: DifficultyLevelValue;

  type: QuestionTypeValue;

  questionKind: QuestionKindValue;

  expectedAnswer?: expectedAnswerType | null;

  answerHint?: answerHintType | null;
  options: optionsType;
  correctOption: optionIndexType;
  position: positionType;
  imageUrl?: urlInputType | null;
  attachmentUrl?: urlInputType | null;
  attachmentTitle?: titleType | null;
}

export interface ChapterContentFolder {
  id: Id;
  chapterId: Id;
  name: string;
  createdAt: dateTimeType;
}

export interface ChapterContent {
  id: Id;
  chapterId: Id;
  folderId: Id | null;
  title: titleType;
  kind: ChapterContentKind;
  url: urlInputType | null;
  mimeType: string | null;
  sizeBytes: number | null;
  createdAt: dateTimeType;
}

export interface Midterm {
  id: Id;
  semesterId: Id;
  code: codeType;
  name: nameType;
  position: positionType;
  isActive: boolean;
  subjectIds: Id[];
  chapterIds: Id[];
  createdAt: dateTimeType;
  updatedAt: dateTimeType;
}

export interface QuizAssignment {
  id: Id;
  title: titleType;
  description: descriptionType;
  classId: Id;
  midtermId: Id | null;
  studentId: Id | null;
  subjectId: Id;
  chapterId: Id | null;
  topicIds: Id[];
  questionCount: number;
  questionKinds?: QuestionKindValue[];
  types?: QuestionTypeValue[];
  difficultyMode?: DifficultyModeValue;
  dueAt: dateTimeType | null;
  isActive: boolean;
  isMarked: boolean;
  targetAll: boolean;
  studentIds?: Id[];
  paperUploadEnabled: boolean;
  assignmentType?: AssignmentType;
  maxAttempts?: number | null;
  instructionFileUrl?: urlInputType | null;
  instructionFileTitle?: string | null;
  instructionFilePath?: string | null;
  instructionFileMimeType?: string | null;
  instructionFileSizeBytes?: number | null;
  requiresPassword?: boolean;
  accessPasswordHash?: string | null;
  createdAt: dateTimeType;
  updatedAt: dateTimeType;
  createdBy: Id | null;
  className?: nameType;
  midtermName?: nameType;
  studentName?: nameType;
  subjectName?: nameType;
}

export interface SubjectTree {
  subject: Subject;
  chapters: Array<
    CatalogChapter & {
      topics: CatalogTopic[];
      contents: ChapterContent[];
      folders: ChapterContentFolder[];
    }
  >;
}
