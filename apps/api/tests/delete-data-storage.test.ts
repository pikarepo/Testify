import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import type { ProfileSnapshot } from 'app-domain';
import type { QuizAssignment } from 'app-shared';
import { AnalyticsAppService } from '../modules/analytics/application/analytics.app.service';
import { AuthAppService } from '../modules/auth/application/auth.app.service';
import { CatalogAppService } from '../modules/catalog/application/catalog.app.service';
import { contentStorage } from '../modules/catalog/infrastructure/storage/local-content-storage';
import { SubmissionAppService } from '../modules/submissions/application/submission.app.service';

const student: ProfileSnapshot = {
  id: 'student-1',
  email: 'student@example.com',
  fullName: 'Student One',
  role: 'student',
  createdAt: '2026-01-01T00:00:00.000Z',
  classId: 'class-1',
};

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
    dueAt: null,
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

describe('admin delete and storage cleanup', () => {
  const remove = spyOn(contentStorage, 'remove').mockResolvedValue(undefined);

  afterEach(() => {
    remove.mockReset();
  });

  test('deleting a submission removes its file and page paths', async () => {
    const repository = {
      deleteSubmission: async () => [
        'submissions/student-1/files/work.pdf',
        'submissions/student-1/images/page-1.png',
        'submissions/student-1/files/work.pdf',
      ],
    };
    const service = new SubmissionAppService(repository as never, {} as never);

    await service.deleteSubmission('submission-1');

    expect(remove.mock.calls.map((call) => call[0]).sort()).toEqual([
      'submissions/student-1/files/work.pdf',
      'submissions/student-1/images/page-1.png',
    ]);
  });

  test('deleting a missing submission fails without touching storage', async () => {
    const service = new SubmissionAppService(
      { deleteSubmission: async () => null } as never,
      {} as never,
    );

    await expect(service.deleteSubmission('missing')).rejects.toThrow(
      'Paper submission not found.',
    );
    expect(remove).not.toHaveBeenCalled();
  });

  test('deleting an assignment removes the teacher file and every submission file', async () => {
    const saved: string[][] = [];
    const assignments = {
      list: async () => [assignment()],
      collectSubmissionPaths: async () => [
        'submissions/student-1/files/work.pdf',
        'submissions/student-1/images/page-1.png',
      ],
      save: async (rows: QuizAssignment[]) => {
        saved.push(rows.map((row) => row.id));
      },
    };
    const service = new CatalogAppService(
      {} as never,
      {} as never,
      assignments as never,
      {} as never,
      {} as never,
    );

    await service.deleteAssignment('assignment-1');

    expect(saved).toEqual([[]]);
    expect(remove.mock.calls.map((call) => call[0]).sort()).toEqual([
      'assignments/assignment-1/files/teacher.pdf',
      'submissions/student-1/files/work.pdf',
      'submissions/student-1/images/page-1.png',
    ]);
  });

  test('deleting an assignment that is not found does not remove files', async () => {
    const assignments = {
      list: async () => [],
      collectSubmissionPaths: async () => [],
      save: async () => undefined,
    };
    const service = new CatalogAppService(
      {} as never,
      {} as never,
      assignments as never,
      {} as never,
      {} as never,
    );

    await expect(service.deleteAssignment('missing')).rejects.toThrow('Quiz assignment not found.');
    expect(remove).not.toHaveBeenCalled();
  });

  test('deleting an attempt removes its row and answers', async () => {
    const deleted: string[] = [];
    const attempts = {
      findSummary: async () => ({ id: 'attempt-1' }),
      delete: async (id: string) => {
        deleted.push(id);
        return true;
      },
    };
    const service = new AnalyticsAppService(
      {} as never,
      attempts as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await service.deleteAttempt('attempt-1');

    expect(deleted).toEqual(['attempt-1']);
  });

  test('deleting a missing attempt fails without calling delete', async () => {
    const attempts = {
      findSummary: async () => null,
      delete: async () => true,
    };
    const service = new AnalyticsAppService(
      {} as never,
      attempts as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await expect(service.deleteAttempt('missing')).rejects.toThrow('Attempt not found.');
  });

  test('deleting a user removes the stored files from their submissions', async () => {
    const profiles = {
      findById: async () => student,
      collectSubmissionStoragePaths: async () => [
        'submissions/student-1/files/work.pdf',
        'submissions/student-1/images/page-1.png',
      ],
      deleteById: async () => undefined,
    };
    const service = new AuthAppService(profiles as never);

    await service.deleteUser('admin-1', 'student-1');

    expect(remove.mock.calls.map((call) => call[0]).sort()).toEqual([
      'submissions/student-1/files/work.pdf',
      'submissions/student-1/images/page-1.png',
    ]);
  });
});
