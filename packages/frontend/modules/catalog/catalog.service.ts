import type {
  answerHintType,
  CatalogChapter,
  CatalogQuestion,
  CatalogTopic,
  ChapterContent,
  ChapterContentFolder,
  ClassRoom,
  DifficultyModeValue,
  expectedAnswerType,
  Id,
  Midterm,
  QuestionKindValue,
  QuestionTypeValue,
  QuizAssignment,
  reasonType,
  Semester,
  Subject,
  SubjectTree,
  titleType,
} from 'app-shared';
import { type HttpRequestOptions, http } from '../../lib';

type Patch = Record<string, unknown>;
/** Upload options may also target a chapter content folder. */
type ContentUploadOptions = HttpRequestOptions & { folderId?: Id | null };

/** Question writes accept the grading fields while staying open to catalog fields. */
type QuestionPatch = Patch & {
  questionKind?: QuestionKindValue;
  expectedAnswer?: expectedAnswerType | null;
  answerHint?: answerHintType | null;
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
  updateSemester(id: Id, input: Patch): Promise<Semester> {
    return http.patch<Semester>(`/catalog/semesters/${id}`, input);
  }
  deleteSemester(id: Id): Promise<null> {
    return http.delete<null>(`/catalog/semesters/${id}`);
  }

  listClasses(semesterId?: Id, options?: HttpRequestOptions): Promise<ClassRoom[]> {
    return http.get<ClassRoom[]>(`/catalog/classes${query({ semesterId })}`, options);
  }
  createClass(input: Patch): Promise<ClassRoom> {
    return http.post<ClassRoom>('/catalog/classes', input);
  }
  updateClass(id: Id, input: Patch): Promise<ClassRoom> {
    return http.patch<ClassRoom>(`/catalog/classes/${id}`, input);
  }
  deleteClass(id: Id): Promise<null> {
    return http.delete<null>(`/catalog/classes/${id}`);
  }
  selectClassroom(input: {
    semesterId: Id;
    classId: Id;
  }): Promise<{ semesterId: Id; classId: Id }> {
    return http.patch('/catalog/me/classroom', input);
  }

  listMidterms(
    params: { semesterId?: Id; classId?: Id } = {},
    options?: HttpRequestOptions,
  ): Promise<Midterm[]> {
    return http.get<Midterm[]>(`/catalog/midterms${query(params)}`, options);
  }
  createMidterm(input: Patch): Promise<Midterm> {
    return http.post<Midterm>('/catalog/midterms', input);
  }
  updateMidterm(id: Id, input: Patch): Promise<Midterm> {
    return http.patch<Midterm>(`/catalog/midterms/${id}`, input);
  }
  deleteMidterm(id: Id): Promise<null> {
    return http.delete<null>(`/catalog/midterms/${id}`);
  }

  listSubjects(classId?: Id, options?: HttpRequestOptions): Promise<Subject[]> {
    return http.get<Subject[]>(`/catalog/subjects${query({ classId })}`, options);
  }
  createSubject(input: Patch): Promise<Subject> {
    return http.post<Subject>('/catalog/subjects', input);
  }
  updateSubject(id: Id, input: Patch): Promise<Subject> {
    return http.patch<Subject>(`/catalog/subjects/${id}`, input);
  }
  deleteSubject(id: Id): Promise<null> {
    return http.delete<null>(`/catalog/subjects/${id}`);
  }
  assignSubject(subjectId: Id, classId: Id): Promise<unknown> {
    return http.post(`/catalog/subjects/${subjectId}/assign`, { classId });
  }
  unassignSubject(subjectId: Id, classId: Id): Promise<unknown> {
    return http.delete(`/catalog/subjects/${subjectId}/assign/${classId}`);
  }
  getTree(subjectId: Id, options?: HttpRequestOptions): Promise<SubjectTree> {
    return http.get<SubjectTree>(`/catalog/subjects/${subjectId}/tree`, options);
  }

  listChapters(subjectId: Id, options?: HttpRequestOptions): Promise<CatalogChapter[]> {
    return http.get<CatalogChapter[]>(`/catalog/chapters${query({ subjectId })}`, options);
  }
  listAllChapters(options?: HttpRequestOptions): Promise<CatalogChapter[]> {
    return http.get<CatalogChapter[]>('/catalog/chapters/all', options);
  }
  createChapter(input: Patch): Promise<CatalogChapter> {
    return http.post<CatalogChapter>('/catalog/chapters', input);
  }
  updateChapter(id: Id, input: Patch): Promise<CatalogChapter> {
    return http.patch<CatalogChapter>(`/catalog/chapters/${id}`, input);
  }
  deleteChapter(id: Id): Promise<null> {
    return http.delete<null>(`/catalog/chapters/${id}`);
  }

  listTopics(
    params: { chapterId?: Id; subjectId?: Id },
    options?: HttpRequestOptions,
  ): Promise<CatalogTopic[]> {
    return http.get<CatalogTopic[]>(`/catalog/topics${query(params)}`, options);
  }
  createTopic(input: Patch): Promise<CatalogTopic> {
    return http.post<CatalogTopic>('/catalog/topics', input);
  }
  updateTopic(id: Id, input: Patch): Promise<CatalogTopic> {
    return http.patch<CatalogTopic>(`/catalog/topics/${id}`, input);
  }
  deleteTopic(id: Id): Promise<null> {
    return http.delete<null>(`/catalog/topics/${id}`);
  }

  listQuestions(
    scope: {
      subjectId?: Id;
      chapterId?: Id;
      topicId?: Id;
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
  updateQuestion(id: Id, input: QuestionPatch): Promise<CatalogQuestion> {
    return http.patch<CatalogQuestion>(`/catalog/questions/${id}`, input);
  }
  deleteQuestion(id: Id): Promise<null> {
    return http.delete<null>(`/catalog/questions/${id}`);
  }
  deleteQuestions(scope: {
    subjectId?: Id;
    chapterId?: Id;
    topicId?: Id;
    confirm: 'DELETE';
  }): Promise<{ deleted: number }> {
    return http.delete<{ deleted: number }>(`/catalog/questions${query(scope)}`);
  }
  uploadQuestionAsset(
    questionId: Id,
    kind: 'image' | 'pdf',
    file: File,
    options?: HttpRequestOptions,
  ): Promise<CatalogQuestion> {
    const form = new FormData();
    form.set('file', file);
    return http.upload<CatalogQuestion>(`/catalog/questions/${questionId}/${kind}`, form, options);
  }
  removeQuestionAsset(questionId: Id, kind: 'image' | 'pdf'): Promise<null> {
    return http.delete<null>(`/catalog/questions/${questionId}/assets/${kind}`);
  }

  listContent(chapterId: Id, options?: HttpRequestOptions): Promise<ChapterContent[]> {
    return http.get<ChapterContent[]>(`/catalog/chapters/${chapterId}/content`, options);
  }
  listFolders(chapterId: Id, options?: HttpRequestOptions): Promise<ChapterContentFolder[]> {
    return http.get<ChapterContentFolder[]>(
      `/catalog/chapters/${chapterId}/content/folders`,
      options,
    );
  }
  createFolder(chapterId: Id, name: string): Promise<ChapterContentFolder> {
    return http.post<ChapterContentFolder>(`/catalog/chapters/${chapterId}/content/folders`, {
      name,
    });
  }
  updateFolder(id: Id, name: string): Promise<ChapterContentFolder> {
    return http.patch<ChapterContentFolder>(`/catalog/content/folders/${id}`, { name });
  }
  deleteFolder(id: Id): Promise<null> {
    return http.delete<null>(`/catalog/content/folders/${id}`);
  }
  moveContent(id: Id, folderId: Id | null): Promise<ChapterContent> {
    return http.patch<ChapterContent>(`/catalog/content/${id}/folder`, { folderId });
  }
  private uploadForm(
    title: string,
    file: File,
    options?: ContentUploadOptions,
  ): {
    body: FormData;
    requestOptions: HttpRequestOptions;
  } {
    const { folderId, ...requestOptions } = options ?? {};
    const body = new FormData();
    body.set('title', title);
    body.set('file', file);
    if (folderId) body.set('folderId', folderId);
    return { body, requestOptions };
  }
  uploadPdf(
    chapterId: Id,
    title: titleType,
    file: File,
    options?: ContentUploadOptions,
  ): Promise<ChapterContent> {
    const { body, requestOptions } = this.uploadForm(title, file, options);
    return http.upload<ChapterContent>(
      `/catalog/chapters/${chapterId}/content`,
      body,
      requestOptions,
    );
  }
  uploadImage(
    chapterId: Id,
    title: titleType,
    file: File,
    options?: ContentUploadOptions,
  ): Promise<ChapterContent> {
    const { body, requestOptions } = this.uploadForm(title, file, options);
    return http.upload<ChapterContent>(
      `/catalog/chapters/${chapterId}/content/image`,
      body,
      requestOptions,
    );
  }
  /** Zip uploads accept (chapterId, file, title?) to match other file uploads. */
  uploadZip(
    chapterId: Id,
    file: File,
    title?: titleType,
    options?: ContentUploadOptions,
  ): Promise<ChapterContent> {
    const { body, requestOptions } = this.uploadForm(title?.trim() || file.name, file, options);
    return http.upload<ChapterContent>(
      `/catalog/chapters/${chapterId}/content/zip`,
      body,
      requestOptions,
    );
  }
  downloadContent(contentId: Id): Promise<Blob> {
    return http.download(`/catalog/content/${contentId}/download`);
  }
  createLinkContent(chapterId: Id, input: Patch): Promise<ChapterContent> {
    return http.post<ChapterContent>(`/catalog/chapters/${chapterId}/content/link`, input);
  }
  deleteContent(id: Id): Promise<null> {
    return http.delete<null>(`/catalog/content/${id}`);
  }

  listAssignments(options?: HttpRequestOptions): Promise<QuizAssignment[]> {
    return http.get<QuizAssignment[]>('/catalog/assignments', options);
  }
  listMyAssignments(midtermId?: Id, options?: HttpRequestOptions): Promise<QuizAssignment[]> {
    return http.get<QuizAssignment[]>(`/catalog/assignments/mine${query({ midtermId })}`, options);
  }
  createAssignment(input: AssignmentPatch): Promise<QuizAssignment> {
    return http.post<QuizAssignment>('/catalog/assignments', input);
  }
  updateAssignment(id: Id, input: AssignmentPatch): Promise<QuizAssignment> {
    return http.patch<QuizAssignment>(`/catalog/assignments/${id}`, input);
  }
  deleteAssignment(id: Id): Promise<null> {
    return http.delete<null>(`/catalog/assignments/${id}`);
  }
  verifyAssignmentPassword(id: Id, password: string): Promise<{ valid: boolean }> {
    return http.post<{ valid: boolean }>(
      `/catalog/assignments/${encodeURIComponent(id)}/verify-password`,
      { password },
    );
  }
  uploadInstructionFile(id: Id, file: File, options?: HttpRequestOptions): Promise<QuizAssignment> {
    const form = new FormData();
    form.set('file', file);
    return http.upload<QuizAssignment>(`/catalog/assignments/${id}/pdf`, form, options);
  }
  removeInstructionFile(id: Id): Promise<QuizAssignment> {
    return http.delete<QuizAssignment>(`/catalog/assignments/${id}/pdf`);
  }

  listBlocked(options?: HttpRequestOptions): Promise<Id[]> {
    return http.get<Id[]>('/auth/users/blocked', options);
  }
  setBlocked(userId: Id, blocked: boolean, reason?: reasonType): Promise<unknown> {
    return http.patch(`/auth/users/${userId}/block`, { blocked, reason });
  }
}

export const catalogService = new CatalogService();
