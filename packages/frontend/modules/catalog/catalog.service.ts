import type {
  CatalogChapter,
  CatalogQuestion,
  CatalogTopic,
  ChapterContent,
  ClassRoom,
  Midterm,
  QuizAssignment,
  Semester,
  Subject,
  SubjectTree,
} from 'app-shared';
import { http } from '../../lib';

type Patch = Record<string, unknown>;

function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const result = search.toString();
  return result ? `?${result}` : '';
}

export class CatalogService {
  listSemesters(): Promise<Semester[]> {
    return http.get<Semester[]>('/catalog/semesters');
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

  listClasses(semesterId?: string): Promise<ClassRoom[]> {
    return http.get<ClassRoom[]>(`/catalog/classes${query({ semesterId })}`);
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
  selectClassroom(input: { semesterId: string; classId: string }): Promise<{ semesterId: string; classId: string }> {
    return http.patch('/catalog/me/classroom', input);
  }

  listMidterms(params: { semesterId?: string; classId?: string } = {}): Promise<Midterm[]> {
    return http.get<Midterm[]>(`/catalog/midterms${query(params)}`);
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

  listSubjects(classId?: string): Promise<Subject[]> {
    return http.get<Subject[]>(`/catalog/subjects${query({ classId })}`);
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
  getTree(subjectId: string): Promise<SubjectTree> {
    return http.get<SubjectTree>(`/catalog/subjects/${subjectId}/tree`);
  }

  listChapters(subjectId: string): Promise<CatalogChapter[]> {
    return http.get<CatalogChapter[]>(`/catalog/chapters${query({ subjectId })}`);
  }
  listAllChapters(): Promise<CatalogChapter[]> {
    return http.get<CatalogChapter[]>('/catalog/chapters/all');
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

  listTopics(params: { chapterId?: string; subjectId?: string }): Promise<CatalogTopic[]> {
    return http.get<CatalogTopic[]>(`/catalog/topics${query(params)}`);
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

  listQuestions(scope: { subjectId?: string; chapterId?: string; topicId?: string; limit?: number; offset?: number; includeTotal?: boolean } = {}): Promise<CatalogQuestion[] | { items: CatalogQuestion[]; total: number; limit: number; offset: number }> {
    return http.get<CatalogQuestion[] | { items: CatalogQuestion[]; total: number; limit: number; offset: number }>(`/catalog/questions${query(scope as any)}`);
  }
  createQuestion(input: Patch): Promise<CatalogQuestion> {
    return http.post<CatalogQuestion>('/catalog/questions', input);
  }
  uploadQuestions(questions: Patch[]): Promise<{ count: number }> {
    return http.post<{ count: number }>('/catalog/questions/bulk', { questions });
  }
  importCatalog(payload: Patch): Promise<Record<string, unknown>> {
    return http.post<Record<string, unknown>>('/catalog/import', payload);
  }
  updateQuestion(id: string, input: Patch): Promise<CatalogQuestion> {
    return http.patch<CatalogQuestion>(`/catalog/questions/${id}`, input);
  }
  deleteQuestion(id: string): Promise<null> {
    return http.delete<null>(`/catalog/questions/${id}`);
  }
  deleteQuestions(scope: { subjectId?: string; chapterId?: string; topicId?: string; confirm: 'DELETE' }): Promise<{ deleted: number }> {
    return http.delete<{ deleted: number }>(`/catalog/questions${query(scope as any)}`);
  }
  uploadQuestionAsset(questionId: string, kind: "image" | "pdf", file: File): Promise<CatalogQuestion> {
    const form = new FormData();
    form.set('file', file);
    return http.upload<CatalogQuestion>(`/catalog/questions/${questionId}/${kind}`, form);
  }
  removeQuestionAsset(questionId: string, kind: "image" | "pdf"): Promise<null> {
    return http.delete<null>(`/catalog/questions/${questionId}/assets/${kind}`);
  }

  listContent(chapterId: string): Promise<ChapterContent[]> {
    return http.get<ChapterContent[]>(`/catalog/chapters/${chapterId}/content`);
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
  createLinkContent(chapterId: string, input: Patch): Promise<ChapterContent> {
    return http.post<ChapterContent>(`/catalog/chapters/${chapterId}/content/link`, input);
  }
  deleteContent(id: string): Promise<null> {
    return http.delete<null>(`/catalog/content/${id}`);
  }

  listAssignments(): Promise<QuizAssignment[]> {
    return http.get<QuizAssignment[]>('/catalog/assignments');
  }
  listMyAssignments(midtermId?: string): Promise<QuizAssignment[]> {
    return http.get<QuizAssignment[]>(`/catalog/assignments/mine${query({ midtermId })}`);
  }
  createAssignment(input: Patch): Promise<QuizAssignment> {
    return http.post<QuizAssignment>('/catalog/assignments', input);
  }
  updateAssignment(id: string, input: Patch): Promise<QuizAssignment> {
    return http.patch<QuizAssignment>(`/catalog/assignments/${id}`, input);
  }
  deleteAssignment(id: string): Promise<null> {
    return http.delete<null>(`/catalog/assignments/${id}`);
  }

  listBlocked(): Promise<string[]> {
    return http.get<string[]>('/auth/users/blocked');
  }
  setBlocked(userId: string, blocked: boolean, reason?: string): Promise<unknown> {
    return http.patch(`/auth/users/${userId}/block`, { blocked, reason });
  }
}

export const catalogService = new CatalogService();
