import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import type { ProfileSnapshot } from 'app-domain';
import type { QuizAssignment } from 'app-shared';
import { CatalogAppService } from '../modules/catalog/application/catalog.app.service';
import { contentStorage } from '../modules/catalog/infrastructure/storage/local-content-storage';

const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46]).buffer;

function profile(overrides: Partial<ProfileSnapshot> = {}): ProfileSnapshot {
  return {
    id: 'student-1',
    email: 'student@example.com',
    fullName: 'Student One',
    role: 'student',
    createdAt: '2026-01-01T00:00:00.000Z',
    classId: 'class-1',
    ...overrides,
  };
}

function assignment(overrides: Partial<QuizAssignment> = {}): QuizAssignment {
  return {
    id: 'assignment-1',
    title: 'File assignment',
    description: '',
    classId: 'class-1',
    midtermId: null,
    studentId: null,
    subjectId: 'subject-1',
    chapterId: null,
    topicIds: [],
    questionCount: 1,
    dueAt: new Date(Date.now() + 60_000).toISOString(),
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    createdBy: 'admin-1',
    questionKinds: ['mcq'],
    difficultyMode: 'mixed',
    types: [],
    isMarked: true,
    targetAll: true,
    studentIds: [],
    paperUploadEnabled: false,
    assignmentType: 'file_assignment',
    maxAttempts: null,
    instructionFilePath: 'assignments/assignment-1/files/teacher.pdf',
    instructionFileTitle: 'teacher.pdf',
    instructionFileMimeType: 'application/pdf',
    instructionFileSizeBytes: 10,
    accessPasswordHash: null,
    requiresPassword: false,
    ...overrides,
  } as QuizAssignment;
}

function makeService(current: QuizAssignment = assignment()) {
  const repository = {
    findClass: async () => ({
      id: 'class-1',
      semesterId: 'semester-1',
      isActive: true,
    }),
  };
  const midterms = {
    list: async () => [
      {
        id: 'midterm-1',
        semesterId: 'semester-1',
        name: 'Current',
        isActive: true,
        position: 0,
        subjectIds: [],
        chapterIds: [],
      },
    ],
  };
  const assignments = {
    findById: async (id: string) => (id === current.id ? current : null),
  };
  return new CatalogAppService(
    repository as never,
    {} as never,
    assignments as never,
    {} as never,
    midterms as never,
  );
}

describe('signed content access', () => {
  const verify = spyOn(contentStorage, 'verifySignedUrl');
  const download = spyOn(contentStorage, 'download');

  afterEach(() => {
    verify.mockReset();
    download.mockReset();
  });

  function mockFile(path: string, mimeType = 'application/pdf') {
    verify.mockResolvedValue({ path, mimeType });
    download.mockResolvedValue(bytes);
  }

  test('another student cannot open someone else’s submission file', async () => {
    mockFile('submissions/student-2/files/work.pdf');
    const service = makeService();

    await expect(
      service.resolveSignedContent('token', profile({ id: 'student-1' })),
    ).rejects.toThrow('You can only open your own submission files.');
    expect(download).not.toHaveBeenCalled();
  });

  test('the owner and an admin can open a submission file', async () => {
    mockFile('submissions/student-1/files/work.pdf');
    const service = makeService();

    await expect(
      service.resolveSignedContent('token', profile({ id: 'student-1' })),
    ).resolves.toMatchObject({ title: 'work.pdf', mimeType: 'application/pdf' });
    await expect(
      service.resolveSignedContent('token', profile({ id: 'admin-1', role: 'admin' })),
    ).resolves.toMatchObject({ title: 'work.pdf' });
  });

  test('unauthenticated callers cannot open submission files', async () => {
    mockFile('submissions/student-1/files/work.pdf');
    const service = makeService();

    await expect(service.resolveSignedContent('token')).rejects.toThrow(
      'Sign in to open this submission file.',
    );
    expect(download).not.toHaveBeenCalled();
  });

  test('a non-enrolled student cannot open a teacher file for another class', async () => {
    mockFile('assignments/assignment-1/files/teacher.pdf');
    const service = makeService();

    await expect(
      service.resolveSignedContent('token', profile({ id: 'student-1', classId: 'class-2' })),
    ).rejects.toThrow('That quiz is not assigned to your class.');
    expect(download).not.toHaveBeenCalled();
  });

  test('a student not targeted by the assignment cannot open its teacher file', async () => {
    mockFile('assignments/assignment-1/files/teacher.pdf');
    const service = makeService(assignment({ targetAll: false, studentIds: ['student-2'] }));

    await expect(
      service.resolveSignedContent('token', profile({ id: 'student-1' })),
    ).rejects.toThrow('That quiz is assigned to other students.');
    expect(download).not.toHaveBeenCalled();
  });

  test('a targeted student in the class can open the teacher file', async () => {
    mockFile('assignments/assignment-1/files/teacher.pdf');
    const service = makeService(assignment({ targetAll: false, studentIds: ['student-1'] }));

    await expect(
      service.resolveSignedContent('token', profile({ id: 'student-1' })),
    ).resolves.toMatchObject({ title: 'teacher.pdf' });
  });
});
