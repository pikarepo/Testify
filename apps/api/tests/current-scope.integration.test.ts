import { describe, expect, test } from 'bun:test';
import type {
  AttemptSummary,
  IAttemptRepository,
  IProfileRepository,
  IQuestionRepository,
  IResponseRepository,
  ProfileSnapshot,
  ResponseFact,
} from 'app-domain';
import { BadRequestError, ForbiddenError, NotFoundError } from 'app-domain';
import type { ClassRoom, Midterm, Semester, Subject } from 'app-shared';
import { AnalyticsAppService } from '../modules/analytics/application/analytics.app.service';
import { AttemptAppService } from '../modules/attempt/application/attempt.app.service';
import { CatalogAppService } from '../modules/catalog/application/catalog.app.service';
import type { QuizAppService } from '../modules/quiz/application/quiz.app.service';

const SEMESTER_ID = '11111111-1111-4111-8111-111111111111';
const CLASS_ID = '22222222-2222-4222-8222-222222222222';
const FORGED_MIDTERM_ID = '33333333-3333-4333-8333-333333333333';
const CURRENT_MIDTERM_ID = '44444444-4444-4444-8444-444444444444';

const semester: Semester = {
  id: SEMESTER_ID,
  code: '2026-1',
  name: 'Spring 2026',
  startsOn: '2026-01-01',
  endsOn: '2026-06-30',
  isActive: true,
};

const classroom: ClassRoom = {
  id: CLASS_ID,
  code: 'PHY-1',
  name: 'Physics 1',
  semesterId: SEMESTER_ID,
  isActive: true,
};

function midterm(id: string, name: string, position: number): Midterm {
  return {
    id,
    semesterId: SEMESTER_ID,
    code: `mid-${position}`,
    name,
    position,
    isActive: true,
    subjectIds: ['physics'],
    chapterIds: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function attempt(id: string, midtermId: string): AttemptSummary {
  return {
    id,
    studentId: 'student-1',
    status: 'submitted',
    questionCount: 2,
    correctCount: 1,
    wrongCount: 1,
    unansweredCount: 0,
    percentage: 50,
    startedAt: '2026-01-02T10:00:00.000Z',
    submittedAt: '2026-01-02T10:20:00.000Z',
    durationSeconds: 1_200,
    midtermId,
    subjectId: 'physics',
  } as AttemptSummary;
}

function response(attemptId: string, overrides: Partial<ResponseFact> = {}): ResponseFact {
  return {
    attemptId,
    studentId: 'student-1',
    questionId: `question-${attemptId}`,
    categoryId: 'topic-physics',
    concept: 'kinematics',
    difficulty: 'moderate',
    isCorrect: true,
    timeSpentSeconds: 30,
    submittedAt: '2026-01-02T10:20:00.000Z',
    ...overrides,
  };
}

function harness(profileOverrides: Partial<ProfileSnapshot> = {}) {
  const student: ProfileSnapshot = {
    id: 'student-1',
    email: 'student@example.edu',
    fullName: 'Test Student',
    role: 'student',
    createdAt: '2026-01-01T00:00:00.000Z',
    classId: CLASS_ID,
    semesterId: SEMESTER_ID,
    ...profileOverrides,
  };
  const admin: ProfileSnapshot = { ...student, id: 'admin-1', role: 'admin' };
  const midterms = [
    midterm(FORGED_MIDTERM_ID, 'Midterm 1', 1),
    midterm(CURRENT_MIDTERM_ID, 'Midterm 2', 2),
  ];
  const subjects: Subject[] = [
    {
      id: 'physics',
      slug: 'physics',
      name: 'Physics',
      description: '',
      isActive: true,
    },
  ];
  const attempts = [attempt('a-low', FORGED_MIDTERM_ID), attempt('a-high', CURRENT_MIDTERM_ID)];
  const responses = [
    response('a-low'),
    response('a-high', {
      expectedAnswer: 'SECRET_REFERENCE_ANSWER',
      ...({
        correctOption: 3,
        answerText: 'SECRET_WRITTEN_ANSWER',
        answerHint: 'SECRET_HINT',
      } as Record<string, unknown>),
    }),
  ];
  const calls = { listClasses: 0, listSemesters: 0, midtermArgs: [] as unknown[][] };

  const profiles = {
    findById: async () => student,
  } as unknown as IProfileRepository;
  const attemptRepo = { listByStudent: async () => attempts } as unknown as IAttemptRepository;
  const responseRepo = { listByStudent: async () => responses } as unknown as IResponseRepository;
  const questions = {
    listCategories: async () => [],
  } as unknown as IQuestionRepository;
  const catalog = {
    listClasses: async () => {
      calls.listClasses += 1;
      return [classroom];
    },
    listSemesters: async () => {
      calls.listSemesters += 1;
      return [semester];
    },
    listMidterms: async (...args: unknown[]) => {
      calls.midtermArgs.push(args);
      return midterms;
    },
    listSubjects: async () => subjects,
    listTopicSummaries: async () => [{ id: 'topic-physics', subjectId: 'physics' }],
  } as unknown as CatalogAppService;

  return {
    service: new AnalyticsAppService(profiles, attemptRepo, responseRepo, questions, catalog),
    student,
    admin,
    calls,
  };
}

describe('server-authoritative current scope for progress', () => {
  test('student /me/progress ignores a forged midtermId and shows only the current period', async () => {
    const { service, student } = harness();

    const progress = await service.getMyProgress(student.id, student, {
      midtermId: FORGED_MIDTERM_ID,
      subjectIds: 'physics',
    });

    expect(progress.currentMidtermId).toBe(CURRENT_MIDTERM_ID);
    expect(progress.currentMidtermName).toBe('Midterm 2');
    expect(progress.midterms.map((midterm) => midterm.midtermId)).toEqual([CURRENT_MIDTERM_ID]);
    // The previous period's attempt is no longer counted in the student view.
    expect(progress.totals.attempts).toBe(1);
    expect(progress.subjects.map((row) => row.subjectId)).toEqual(['physics']);
  });

  test('exposes the current semester id/name from the signed-in profile', async () => {
    const { service, student, calls } = harness();

    const progress = await service.getMyProgress(student.id, student, {});

    expect(progress.currentSemesterId).toBe(SEMESTER_ID);
    expect(progress.currentSemesterName).toBe('Spring 2026');
    // profile.semesterId wins, so no class lookup is needed.
    expect(calls.listClasses).toBe(0);
    expect(calls.listSemesters).toBe(1);
  });

  test('falls back to the assigned class semester when the profile has none', async () => {
    const { service, student } = harness({ semesterId: null });

    const progress = await service.getMyProgress(student.id, student, {});

    expect(progress.currentSemesterId).toBe(SEMESTER_ID);
    expect(progress.currentSemesterName).toBe('Spring 2026');
  });

  test('does not expose correct answer values in the progress payload', async () => {
    const { service, student } = harness();

    const serialised = JSON.stringify(await service.getMyProgress(student.id, student, {}));

    expect(serialised).not.toContain('SECRET_REFERENCE_ANSWER');
    expect(serialised).not.toContain('SECRET_WRITTEN_ANSWER');
    expect(serialised).not.toContain('SECRET_HINT');
    expect(serialised).not.toContain('correctOption');
    expect(serialised).not.toContain('answerHint');
  });

  test('student /me/report always uses the current period, never a past id', async () => {
    const { service, student } = harness();

    const forged = await service.getMyReport(student.id, student, FORGED_MIDTERM_ID);
    expect(forged.totals.attempts).toBe(1);

    const implicit = await service.getMyReport(student.id, student);
    expect(implicit.totals.attempts).toBe(1);
  });

  test('admin report builder can still open a past midterm', async () => {
    const { service, student } = harness();

    const all = await service.getStudentReport(student.id);
    expect(all.totals.attempts).toBe(2);
    expect(all.byCategory.reduce((total, row) => total + row.total, 0)).toBe(2);

    const scoped = await service.getStudentReport(student.id, CURRENT_MIDTERM_ID);
    expect(scoped.totals.attempts).toBe(1);
    expect(scoped.byCategory.reduce((total, row) => total + row.total, 0)).toBe(1);
  });

  test('student attempt history and detail hide previous midterms', async () => {
    const rows = [attempt('a-low', FORGED_MIDTERM_ID), attempt('a-high', CURRENT_MIDTERM_ID)];
    const repository = {
      listByStudent: async () => rows,
      findSummary: async (id: string) => rows.find((row) => row.id === id) ?? null,
      findResponses: async () => [],
    } as unknown as IAttemptRepository;
    const service = new AttemptAppService({} as IQuestionRepository, repository, undefined, {
      resolveCurrentMidtermId: async () => CURRENT_MIDTERM_ID,
    } as unknown as QuizAppService);
    const { student, admin } = harness();

    expect((await service.listMine(student.id, student)).map((row) => row.id)).toEqual(['a-high']);
    expect((await service.listMine(student.id, admin)).map((row) => row.id)).toEqual([
      'a-low',
      'a-high',
    ]);

    await expect(service.getMine(student.id, 'a-low', student)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    expect((await service.getMine(student.id, 'a-high', student)).attempt.id).toBe('a-high');
  });

  test('saving a current midterm retires the previous one', async () => {
    const retired: string[] = [];
    const subject: Subject = {
      id: 'physics',
      slug: 'physics',
      name: 'Physics',
      description: '',
      isActive: true,
    };
    const service = new CatalogAppService(
      {
        listSemesters: async () => [semester],
        listSubjects: async () => [subject],
        findChapter: async () => null,
        findChaptersByIds: async () => [],
      } as never,
      {} as never,
      {} as never,
      {} as never,
      {
        create: async (midterm: Midterm) => midterm,
        deactivateOthers: async (_semesterId: string, keepId: string) => {
          retired.push(keepId);
        },
      } as never,
    );

    const created = await service.createMidterm({
      semesterId: SEMESTER_ID,
      code: 'mid-3',
      name: 'Mid 3',
      position: 3,
      isActive: true,
      subjectIds: [subject.id],
      chapterIds: [],
    });

    expect(retired).toEqual([created.id]);
  });

  test('a current midterm cannot have an empty subject scope', async () => {
    const service = new CatalogAppService(
      {
        listSemesters: async () => [semester],
        listSubjects: async () => [],
        findChapter: async () => null,
        findChaptersByIds: async () => [],
      } as never,
      {} as never,
      {} as never,
      {} as never,
      { create: async (midterm: Midterm) => midterm } as never,
    );

    await expect(
      service.createMidterm({
        semesterId: SEMESTER_ID,
        code: 'mid-empty',
        name: 'Empty',
        position: 4,
        isActive: true,
        subjectIds: [],
        chapterIds: [],
      }),
    ).rejects.toBeInstanceOf(BadRequestError);
  });

  test('admin per-student progress keeps midtermId but refuses non-admins', async () => {
    const { service, student, admin } = harness();

    const filtered = await service.getStudentProgress(
      student.id,
      { midtermId: FORGED_MIDTERM_ID },
      admin,
    );
    expect(filtered.midterms.map((midterm) => midterm.midtermId)).toEqual([FORGED_MIDTERM_ID]);

    await expect(
      service.getStudentProgress(student.id, {}, { ...student, role: 'student' }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      service.getStudentProgress(student.id, {}, undefined as unknown as ProfileSnapshot),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
});
