import type { AssignmentType, dateTimeType, descriptionType, Id, titleType } from 'app-shared';

export interface QuizAssignmentReadModel {
  id: Id;
  assignmentType: AssignmentType;
  title: titleType;
  description: descriptionType;
  classId: Id;
  subjectId: Id;
  midtermId: Id | null;
  chapterId: Id | null;
  topicIds: Id[];
  questionCount: number;
  maxAttempts: number | null;
  dueAt: dateTimeType | null;
  isActive: boolean;
  isMarked: boolean;
  paperUploadEnabled: boolean;
  targetAll: boolean;
  studentIds: Id[];
  createdBy: Id;
  createdAt: dateTimeType;
  updatedAt: dateTimeType;
}
