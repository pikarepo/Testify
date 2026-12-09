import { BadRequestError, NotFoundError } from 'app-domain';
import type { SubjectTree } from 'app-shared';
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
  updateSemester(id: string, input: Parameters<typeof semesters.updateSemester>[1]) {
    return semesters.updateSemester(id, input);
  }
  deleteSemester(id: string) {
    return semesters.deleteSemester(id);
  }
  listClasses(semesterId?: string) {
    return semesters.listClasses(semesterId);
  }
  createClass(input: Parameters<typeof semesters.createClass>[0]) {
    return semesters.createClass(input);
  }
  updateClass(id: string, input: Parameters<typeof semesters.updateClass>[1]) {
    return semesters.updateClass(id, input);
  }
  deleteClass(id: string) {
    return semesters.deleteClass(id);
  }
  findClass(classId: string) {
    return semesters.findClass(classId);
  }

  listSubjects(classId?: string) {
    return subjects.listSubjects(classId);
  }
  findSubject(subjectId: string) {
    return subjects.findSubject(subjectId);
  }
  isSubjectAssigned(classId: string, subjectId: string) {
    return subjects.isSubjectAssigned(classId, subjectId);
  }
  listUserNames() {
    return subjects.listUserNames();
  }
  findUserClass(userId: string) {
    return subjects.findUserClass(userId);
  }
  createSubject(input: Parameters<typeof subjects.createSubject>[0]) {
    return subjects.createSubject(input);
  }
  updateSubject(id: string, input: Parameters<typeof subjects.updateSubject>[1]) {
    return subjects.updateSubject(id, input);
  }
  deleteSubject(id: string) {
    return subjects.deleteSubject(id);
  }
  assignSubject(classId: string, subjectId: string) {
    return subjects.assignSubject(classId, subjectId);
  }
  unassignSubject(classId: string, subjectId: string) {
    return subjects.unassignSubject(classId, subjectId);
  }
  setClassroom(userId: string, semesterId: string, classId: string) {
    return subjects.setClassroom(userId, semesterId, classId);
  }

  findChapter(chapterId: string) {
    return chapters.findChapter(chapterId);
  }
  listChapters(subjectId: string, limit = 1_000, offset = 0) {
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
  updateChapter(id: string, input: Parameters<typeof chapters.updateChapter>[1]) {
    return chapters.updateChapter(id, input);
  }
  deleteChapter(id: string) {
    return chapters.deleteChapter(id);
  }

  listTopics(chapterId?: string, subjectId?: string, limit = 1_000, offset = 0) {
    return topics.listTopics(chapterId, subjectId, limit, offset);
  }
  listTopicsInChapters(chapterIds: readonly string[], limit = 1_000, offset = 0) {
    return topics.listTopicsInChapters(chapterIds, limit, offset);
  }
  createTopic(input: Parameters<typeof topics.createTopic>[0]) {
    return topics.createTopic(input);
  }
  updateTopic(id: string, input: Parameters<typeof topics.updateTopic>[1]) {
    return topics.updateTopic(id, input);
  }
  deleteTopic(id: string) {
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
  updateQuestion(id: string, input: Parameters<typeof questions.updateQuestion>[1]) {
    return questions.updateQuestion(id, input);
  }
  findQuestion(id: string) {
    return questions.findQuestion(id);
  }
  deleteQuestion(id: string) {
    return questions.deleteQuestion(id);
  }
  getQuestionStats(subjectId: string) {
    return questions.getQuestionStats(subjectId);
  }

  listContents(chapterId: string, allowedChapterIds?: readonly string[]) {
    return contents.listContents(chapterId, allowedChapterIds);
  }
  createContent(input: Parameters<typeof contents.createContent>[0]) {
    return contents.createContent(input);
  }
  findContent(id: string, allowedChapterIds?: readonly string[]) {
    return contents.findContent(id, allowedChapterIds);
  }
  deleteContent(id: string) {
    return contents.deleteContent(id);
  }

  importBulk(payload: unknown) {
    return importer.importBulk(payload);
  }

  /** Subject tree assembled from the same per-table repositories as the API. */
  async getSubjectTree(subjectId: string): Promise<SubjectTree | null> {
    const subject = await this.findSubject(subjectId);
    if (!subject) return null;

    const chapterRows = await this.listChapters(subjectId);
    const chapterIds = chapterRows.map((chapter) => chapter.id);
    const [topicRows, contentRows, counts] = await Promise.all([
      this.listTopics(undefined, subjectId),
      contents.listContentsInChapters(chapterIds),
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
            title: content.title,
            kind: content.kind,
            url: content.url,
            mimeType: content.mimeType,
            sizeBytes: content.sizeBytes,
            createdAt: content.createdAt,
          })),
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

export function assertFound<T>(value: T | null, message = 'Resource not found.'): T {
  if (!value) throw new NotFoundError(message);
  return value;
}
