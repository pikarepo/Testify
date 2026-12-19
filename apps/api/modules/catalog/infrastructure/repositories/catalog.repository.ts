import { BadRequestError, NotFoundError } from 'app-domain';
import type { Id, SubjectTree } from 'app-shared';
import * as importer from './catalog-import.repository';
import * as chapters from './chapter.repository';
import * as contents from './chapter-content.repository';
import * as questions from './question.repository';
import * as semesters from './semester.repository';
import * as subjects from './subject.repository';
import * as topics from './topic.repository';

export type {
  CatalogQuestionStatRow,
  QuestionListScope,
  QuestionUpdateInput,
  QuestionWriteInput,
} from './catalog-shared';
export {
  ALL_QUESTION_TYPES,
  normalizeQuestionType,
  normalizeQuestionTypes,
  questionTypeFilterValues,
} from './question-types';

/** Thin façade so the application layer keeps its original repository API. */
export class CatalogRepository {
  listSemesters() {
    return semesters.listSemesters();
  }
  createSemester(input: Parameters<typeof semesters.createSemester>[0]) {
    return semesters.createSemester(input);
  }
  updateSemester(id: Id, input: Parameters<typeof semesters.updateSemester>[1]) {
    return semesters.updateSemester(id, input);
  }
  deleteSemester(id: Id) {
    return semesters.deleteSemester(id);
  }
  listClasses(semesterId?: Id) {
    return semesters.listClasses(semesterId);
  }
  createClass(input: Parameters<typeof semesters.createClass>[0]) {
    return semesters.createClass(input);
  }
  updateClass(id: Id, input: Parameters<typeof semesters.updateClass>[1]) {
    return semesters.updateClass(id, input);
  }
  deleteClass(id: Id) {
    return semesters.deleteClass(id);
  }
  findClass(classId: Id) {
    return semesters.findClass(classId);
  }

  listSubjects(classId?: Id) {
    return subjects.listSubjects(classId);
  }
  findSubject(subjectId: Id) {
    return subjects.findSubject(subjectId);
  }
  isSubjectAssigned(classId: Id, subjectId: Id) {
    return subjects.isSubjectAssigned(classId, subjectId);
  }
  listUserNames(ids?: readonly string[]) {
    return subjects.listUserNames(ids);
  }
  findUserClasses(userIds: readonly string[]) {
    return subjects.findUserClasses(userIds);
  }
  findUserClass(userId: Id) {
    return subjects.findUserClass(userId);
  }
  createSubject(input: Parameters<typeof subjects.createSubject>[0]) {
    return subjects.createSubject(input);
  }
  updateSubject(id: Id, input: Parameters<typeof subjects.updateSubject>[1]) {
    return subjects.updateSubject(id, input);
  }
  deleteSubject(id: Id) {
    return subjects.deleteSubject(id);
  }
  assignSubject(classId: Id, subjectId: Id) {
    return subjects.assignSubject(classId, subjectId);
  }
  unassignSubject(classId: Id, subjectId: Id) {
    return subjects.unassignSubject(classId, subjectId);
  }
  setClassroom(userId: Id, semesterId: Id, classId: Id) {
    return subjects.setClassroom(userId, semesterId, classId);
  }

  findChapter(chapterId: Id) {
    return chapters.findChapter(chapterId);
  }
  listChapters(subjectId: Id, limit = 1_000, offset = 0) {
    return chapters.listChapters(subjectId, limit, offset);
  }
  listChaptersInSubjects(subjectIds: readonly string[], limit = 1_000, offset = 0) {
    return chapters.listChaptersInSubjects(subjectIds, limit, offset);
  }
  listAllChapters(limit = 1_000, offset = 0) {
    return chapters.listAllChapters(limit, offset);
  }
  createChapter(input: Parameters<typeof chapters.createChapter>[0]) {
    return chapters.createChapter(input);
  }
  updateChapter(id: Id, input: Parameters<typeof chapters.updateChapter>[1]) {
    return chapters.updateChapter(id, input);
  }
  deleteChapter(id: Id) {
    return chapters.deleteChapter(id);
  }

  listTopics(chapterId?: Id, subjectId?: Id, limit = 1_000, offset = 0) {
    return topics.listTopics(chapterId, subjectId, limit, offset);
  }
  listTopicSubjects(subjectIds?: readonly string[]) {
    return topics.listTopicSubjects(subjectIds);
  }
  listTopicsInChapters(chapterIds: readonly string[], limit = 1_000, offset = 0) {
    return topics.listTopicsInChapters(chapterIds, limit, offset);
  }
  createTopic(input: Parameters<typeof topics.createTopic>[0]) {
    return topics.createTopic(input);
  }
  updateTopic(id: Id, input: Parameters<typeof topics.updateTopic>[1]) {
    return topics.updateTopic(id, input);
  }
  deleteTopic(id: Id) {
    return topics.deleteTopic(id);
  }

  listQuestions(scope: Parameters<typeof questions.listQuestions>[0] = {}) {
    return questions.listQuestions(scope);
  }
  deleteQuestions(scope: Parameters<typeof questions.deleteQuestions>[0]) {
    return questions.deleteQuestions(scope);
  }
  createQuestion(input: Parameters<typeof questions.createQuestion>[0]) {
    return questions.createQuestion(input);
  }
  createQuestions(inputs: Parameters<typeof questions.createQuestions>[0]) {
    return questions.createQuestions(inputs);
  }
  updateQuestion(id: Id, input: Parameters<typeof questions.updateQuestion>[1]) {
    return questions.updateQuestion(id, input);
  }
  findQuestion(id: Id) {
    return questions.findQuestion(id);
  }
  deleteQuestion(id: Id) {
    return questions.deleteQuestion(id);
  }
  getQuestionStats(subjectId: Id) {
    return questions.getQuestionStats(subjectId);
  }
  getQuestionStatsForSubjects(subjectIds: readonly string[]) {
    return questions.getQuestionStatsForSubjects(subjectIds);
  }

  listContents(chapterId: Id, allowedChapterIds?: readonly string[]) {
    return contents.listContents(chapterId, allowedChapterIds);
  }
  listContentsInChapters(chapterIds: readonly string[]) {
    return contents.listContentsInChapters(chapterIds);
  }
  listFolders(chapterId: Id, allowedChapterIds?: readonly string[]) {
    return contents.listFolders(chapterId, allowedChapterIds);
  }
  listFoldersInChapters(chapterIds: readonly string[]) {
    return contents.listFoldersInChapters(chapterIds);
  }
  createFolder(input: Parameters<typeof contents.createFolder>[0]) {
    return contents.createFolder(input);
  }
  findFolder(id: Id, allowedChapterIds?: readonly string[]) {
    return contents.findFolder(id, allowedChapterIds);
  }
  updateFolder(id: Id, name: string) {
    return contents.updateFolder(id, name);
  }
  deleteFolder(id: Id) {
    return contents.deleteFolder(id);
  }
  moveContent(id: Id, folderId: string | null) {
    return contents.moveContent(id, folderId);
  }
  findChaptersByIds(chapterIds: readonly string[]) {
    return chapters.findChaptersByIds(chapterIds);
  }
  createContent(input: Parameters<typeof contents.createContent>[0]) {
    return contents.createContent(input);
  }
  findContent(id: Id, allowedChapterIds?: readonly string[]) {
    return contents.findContent(id, allowedChapterIds);
  }
  deleteContent(id: Id) {
    return contents.deleteContent(id);
  }

  importBulk(payload: unknown) {
    return importer.importBulk(payload);
  }

  /** Subject tree assembled from the same per-table repositories as the API. */
  async getSubjectTree(subjectId: Id): Promise<SubjectTree | null> {
    const subject = await this.findSubject(subjectId);
    if (!subject) return null;

    const chapterRows = await this.listChapters(subjectId);
    const chapterIds = chapterRows.map((chapter) => chapter.id);
    const [topicRows, contentRows, folderRows, counts] = await Promise.all([
      this.listTopics(undefined, subjectId),
      contents.listContentsInChapters(chapterIds),
      contents.listFoldersInChapters(chapterIds),
      questions
        .countQuestionsBySubject(subjectId)
        .then((value) => value ?? questions.countQuestionsFromRows(subjectId)),
    ]);

    return {
      subject,
      chapters: chapterRows.map((chapter) => ({
        ...chapter,
        topics: topicRows
          .filter((topic) => topic.chapterId === chapter.id)
          .map((topic) => ({ ...topic, questionCount: counts.get(topic.id) ?? 0 })),
        contents: contentRows
          .filter((content) => content.chapterId === chapter.id)
          .map((content) => ({
            id: content.id,
            chapterId: content.chapterId,
            folderId: content.folderId,
            title: content.title,
            kind: content.kind,
            url: content.url,
            mimeType: content.mimeType,
            sizeBytes: content.sizeBytes,
            createdAt: content.createdAt,
          })),
        folders: folderRows.filter((folder) => folder.chapterId === chapter.id),
      })),
    };
  }
}

export class NotConfiguredError extends BadRequestError {
  constructor() {
    super(
      'The catalog migrations have not been applied yet. Run supabase/migrations/0004_catalog_and_classes.sql first.',
    );
  }
}

export function assertFound<T>(value: T | null | undefined, message = 'Resource not found.'): T {
  if (value === null || value === undefined) throw new NotFoundError(message);
  return value;
}
