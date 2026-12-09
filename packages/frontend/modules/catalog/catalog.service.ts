import type {
  CatalogChapter,
  CatalogQuestion,
  CatalogTopic,
  ChapterContent,
  ClassRoom,
  DifficultyModeValue,
  Midterm,
  QuestionKindValue,
  QuestionTypeValue,
  QuizAssignment,
  Semester,
  Subject,
  SubjectTree,
} from 'app-shared';
import { http, type HttpRequestOptions } from '../../lib';

type Patch = Record<string, unknown>;

/** Question writes accept the grading fields while staying open to catalog fields. */
type QuestionPatch = Patch & {
  questionKind?: QuestionKindValue;
  expectedAnswer?: string | null;
  answerHint?: string | null;
  questionKinds?: QuestionKindValue[];
  difficultyMode?: DifficultyModeValue;
};

/** Assignment writes can constrain answer formats, question styles and difficulty. */
type AssignmentPatch = Patch & {
  questionKinds?: QuestionKindValue[];
  types?: QuestionTypeValue[];
  difficultyMode?: DifficultyModeValue;
};

function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const result = search.toString();
  return result ? `?${result}` : '';
}

export class CatalogService {
  listSemesters(options?: HttpRequestOptions): Promise<Semester[]> {
    return http.get<Semester[]>('/catalog/semesters', options);
  }
  createSemester(input: Patch): Promise<Semester> {
    return http.post<Semester>('/catalog/semesters', input);
  }
  updateSemester(id: string, input: Patch): Promise<Semester> {
    return http.patch<Semester>(`/catalog/semesters/${id}`, input);
  }
  deleteSemester(id: string): Promise<null> {
    return http.delete<null>(`/catalog/semesters/${id}`);
  }

  listClasses(semesterId?: string, options?: HttpRequestOptions): Promise<ClassRoom[]> {
    return http.get<ClassRoom[]>(`/catalog/classes${query({ semesterId })}`, options);
  }
  createClass(input: Patch): Promise<ClassRoom> {
    return http.post<ClassRoom>('/catalog/classes', input);
  }
  updateClass(id: string, input: Patch): Promise<ClassRoom> {
    return http.patch<ClassRoom>(`/catalog/classes/${id}`, input);
  }
  deleteClass(id: string): Promise<null> {
    return http.delete<null>(`/catalog/classes/${id}`);
  }
  selectClassroom(input: {
    semesterId: string;
    classId: string;
  }): Promise<{ semesterId: string; classId: string }> {
    return http.patch('/catalog/me/classroom', input);
  }

  listMidterms(
    params: { semesterId?: string; classId?: string } = {},
    options?: HttpRequestOptions,
  ): Promise<Midterm[]> {
    return http.get<Midterm[]>(`/catalog/midterms${query(params)}`, options);
  }
  createMidterm(input: Patch): Promise<Midterm> {
    return http.post<Midterm>('/catalog/midterms', input);
  }
  updateMidterm(id: string, input: Patch): Promise<Midterm> {
    return http.patch<Midterm>(`/catalog/midterms/${id}`, input);
  }
  deleteMidterm(id: string): Promise<null> {
    return http.delete<null>(`/catalog/midterms/${id}`);
  }

  listSubjects(classId?: string, options?: HttpRequestOptions): Promise<Subject[]> {
    return http.get<Subject[]>(`/catalog/subjects${query({ classId })}`, options);
  }
  createSubject(input: Patch): Promise<Subject> {
    return http.post<Subject>('/catalog/subjects', input);
  }
  updateSubject(id: string, input: Patch): Promise<Subject> {
    return http.patch<Subject>(`/catalog/subjects/${id}`, input);
  }
  deleteSubject(id: string): Promise<null> {
    return http.delete<null>(`/catalog/subjects/${id}`);
  }
  assignSubject(subjectId: string, classId: string): Promise<unknown> {
    return http.post(`/catalog/subjects/${subjectId}/assign`, { classId });
  }
  unassignSubject(subjectId: string, classId: string): Promise<unknown> {
    return http.delete(`/catalog/subjects/${subjectId}/assign/${classId}`);
  }
  getTree(subjectId: string, options?: HttpRequestOptions): Promise<SubjectTree> {
    return http.get<SubjectTree>(`/catalog/subjects/${subjectId}/tree`, options);
  }

  listChapters(subjectId: string, options?: HttpRequestOptions): Promise<CatalogChapter[]> {
    return http.get<CatalogChapter[]>(`/catalog/chapters${query({ subjectId })}`, options);
  }
  listAllChapters(options?: HttpRequestOptions): Promise<CatalogChapter[]> {
    return http.get<CatalogChapter[]>('/catalog/chapters/all', options);
  }
  createChapter(input: Patch): Promise<CatalogChapter> {
    return http.post<CatalogChapter>('/catalog/chapters', input);
  }
  updateChapter(id: string, input: Patch): Promise<CatalogChapter> {
    return http.patch<CatalogChapter>(`/catalog/chapters/${id}`, input);
  }
  deleteChapter(id: string): Promise<null> {
    return http.delete<null>(`/catalog/chapters/${id}`);
  }

  listTopics(
    params: { chapterId?: string; subjectId?: string },
    options?: HttpRequestOptions,
  ): Promise<CatalogTopic[]> {
    return http.get<CatalogTopic[]>(`/catalog/topics${query(params)}`, options);
  }
  createTopic(input: Patch): Promise<CatalogTopic> {
    return http.post<CatalogTopic>('/catalog/topics', input);
  }
  updateTopic(id: string, input: Patch): Promise<CatalogTopic> {
    return http.patch<CatalogTopic>(`/catalog/topics/${id}`, input);
  }
  deleteTopic(id: string): Promise<null> {
    return http.delete<null>(`/catalog/topics/${id}`);
  }

  listQuestions(
    scope: {
      subjectId?: string;
      chapterId?: string;
      topicId?: string;
      questionKinds?: QuestionKindValue[];
      types?: QuestionTypeValue[];
      difficultyMode?: DifficultyModeValue;
      limit?: number;
      offset?: number;
      includeTotal?: boolean;
    } = {},
    options?: HttpRequestOptions,
  ): Promise<
    CatalogQuestion[] | { items: CatalogQuestion[]; total: number; limit: number; offset: number }
  > {
    // Arrays are serialised here so the wire format is explicitly CSV; other
    // filters keep their existing string/number handling.
    const params: Record<string, string | number | undefined> = {
      subjectId: scope.subjectId,
      chapterId: scope.chapterId,
      topicId: scope.topicId,
      questionKinds: scope.questionKinds?.length ? scope.questionKinds.join(',') : undefined,
      types: scope.types?.length ? scope.types.join(',') : undefined,
      difficultyMode: scope.difficultyMode,
      limit: scope.limit,
      offset: scope.offset,
      includeTotal: scope.includeTotal === undefined ? undefined : String(scope.includeTotal),
    };
    return http.get<
      CatalogQuestion[] | { items: CatalogQuestion[]; total: number; limit: number; offset: number }
    >(`/catalog/questions${query(params)}`, options);
  }
  createQuestion(input: QuestionPatch): Promise<CatalogQuestion> {
    return http.post<CatalogQuestion>('/catalog/questions', input);
  }
  uploadQuestions(questions: QuestionPatch[]): Promise<{ count: number }> {
    return http.post<{ count: number }>('/catalog/questions/bulk', { questions });
  }
  importCatalog(payload: Patch): Promise<Record<string, unknown>> {
    return http.post<Record<string, unknown>>('/catalog/import', payload);
  }
  updateQuestion(id: string, input: QuestionPatch): Promise<CatalogQuestion> {
    return http.patch<CatalogQuestion>(`/catalog/questions/${id}`, input);
  }
  deleteQuestion(id: string): Promise<null> {
    return http.delete<null>(`/catalog/questions/${id}`);
  }
  deleteQuestions(scope: {
    subjectId?: string;
    chapterId?: string;
    topicId?: string;
    confirm: 'DELETE';
  }): Promise<{ deleted: number }> {
    return http.delete<{ deleted: number }>(`/catalog/questions${query(scope as any)}`);
  }
  uploadQuestionAsset(
    questionId: string,
    kind: 'image' | 'pdf',
    file: File,
  ): Promise<CatalogQuestion> {
    const form = new FormData();
    form.set('file', file);
    return http.upload<CatalogQuestion>(`/catalog/questions/${questionId}/${kind}`, form);
  }
  removeQuestionAsset(questionId: string, kind: 'image' | 'pdf'): Promise<null> {
    return http.delete<null>(`/catalog/questions/${questionId}/assets/${kind}`);
  }

  listContent(chapterId: string, options?: HttpRequestOptions): Promise<ChapterContent[]> {
    return http.get<ChapterContent[]>(`/catalog/chapters/${chapterId}/content`, options);
  }
  uploadPdf(chapterId: string, title: string, file: File): Promise<ChapterContent> {
    const form = new FormData();
    form.set('title', title);
    form.set('file', file);
    return http.upload<ChapterContent>(`/catalog/chapters/${chapterId}/content`, form);
  }
  uploadImage(chapterId: string, title: string, file: File): Promise<ChapterContent> {
    const form = new FormData();
    form.set('title', title);
    form.set('file', file);
    return http.upload<ChapterContent>(`/catalog/chapters/${chapterId}/content/image`, form);
  }
  /** Zip uploads accept (chapterId, file, title?) to match other file uploads. */
  uploadZip(chapterId: string, file: File, title?: string): Promise<ChapterContent> {
    const form = new FormData();
    form.set('title', title?.trim() || file.name);
    form.set('file', file);
    return http.upload<ChapterContent>(`/catalog/chapters/${chapterId}/content/zip`, form);
  }
  downloadContent(contentId: string): Promise<Blob> {
    return http.download(`/catalog/content/${contentId}/download`);
  }
  createLinkContent(chapterId: string, input: Patch): Promise<ChapterContent> {
    return http.post<ChapterContent>(`/catalog/chapters/${chapterId}/content/link`, input);
  }
  deleteContent(id: string): Promise<null> {
    return http.delete<null>(`/catalog/content/${id}`);
  }

  listAssignments(options?: HttpRequestOptions): Promise<QuizAssignment[]> {
    return http.get<QuizAssignment[]>('/catalog/assignments', options);
  }
  listMyAssignments(midtermId?: string, options?: HttpRequestOptions): Promise<QuizAssignment[]> {
    return http.get<QuizAssignment[]>(
      `/catalog/assignments/mine${query({ midtermId })}`,
      options,
    );
  }
  createAssignment(input: AssignmentPatch): Promise<QuizAssignment> {
    return http.post<QuizAssignment>('/catalog/assignments', input);
  }
  updateAssignment(id: string, input: AssignmentPatch): Promise<QuizAssignment> {
    return http.patch<QuizAssignment>(`/catalog/assignments/${id}`, input);
  }
  deleteAssignment(id: string): Promise<null> {
    return http.delete<null>(`/catalog/assignments/${id}`);
  }

  listBlocked(options?: HttpRequestOptions): Promise<string[]> {
    return http.get<string[]>('/auth/users/blocked', options);
  }
  setBlocked(userId: string, blocked: boolean, reason?: string): Promise<unknown> {
    return http.patch(`/auth/users/${userId}/block`, { blocked, reason });
  }
}

export const catalogService = new CatalogService();
