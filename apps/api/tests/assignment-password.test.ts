import { describe, expect, test } from 'bun:test';
import type { ProfileSnapshot } from 'app-domain';
import type { QuizAssignment } from 'app-shared';
import { verifyAssignmentPasswordDto } from 'app-shared';
import type { CatalogAppService as CatalogServiceType } from '../modules/catalog/application/catalog.app.service';
import { CatalogAppService } from '../modules/catalog/application/catalog.app.service';
import { SubmissionAppService } from '../modules/submissions/application/submission.app.service';
import type { SubmissionRepository } from '../modules/submissions/infrastructure/submission.repository';

const student: ProfileSnapshot = {
  id: 'student-1',
  email: 'student@example.com',
  fullName: 'Student One',
  role: 'student',
  createdAt: '2026-01-01T00:00:00.000Z',
  classId: 'class-1',
};

function passwordAssignment(hash: string | null): QuizAssignment {
  return { accessPasswordHash: hash } as QuizAssignment;
}

describe('assignment password verification', () => {
  test('the DTO requires a non-empty password and bounds its length', () => {
    expect(verifyAssignmentPasswordDto.safeParse({ password: 'secret' }).success).toBe(true);
    expect(verifyAssignmentPasswordDto.safeParse({ password: '   ' }).success).toBe(false);
    expect(verifyAssignmentPasswordDto.safeParse({ password: 'x'.repeat(201) }).success).toBe(
      false,
    );
  });

  test('accepts the stored password and rejects a wrong one with a neutral message', async () => {
    const service = Object.create(CatalogAppService.prototype) as CatalogServiceType;
    const hash = await Bun.password.hash('secret');
    await expect(
      service.verifyAssignmentPassword(passwordAssignment(hash), 'secret'),
    ).resolves.toBe(undefined);
    await expect(
      service.verifyAssignmentPassword(passwordAssignment(hash), 'wrong'),
    ).rejects.toThrow('Incorrect assignment password. Ask your instructor.');
    await expect(
      service.verifyAssignmentPassword(passwordAssignment(null), undefined),
    ).resolves.toBe(undefined);
  });
});

describe('password-protected submission deletes', () => {
  function makeService() {
    const calls: {
      verified: Array<{ assignmentId: string; password?: string }>;
      deletedPages: string[];
      clearedFiles: string[];
    } = { verified: [], deletedPages: [], clearedFiles: [] };

    const catalog = {
      getAssignable: async (assignmentId: string) => ({
        id: assignmentId,
        accessPasswordHash: 'h',
      }),
      verifyAssignmentPassword: async (
        assignment: QuizAssignment,
        password: string | undefined,
      ) => {
        calls.verified.push({ assignmentId: assignment.id, password });
      },
    } as unknown as CatalogServiceType;

    const repository = {
      findPage: async () => ({
        id: 'page-1',
        assignmentId: 'assignment-1',
        studentId: student.id,
        status: 'draft',
      }),
      deletePage: async (pageId: string) => {
        calls.deletedPages.push(pageId);
        return null;
      },
      findForStudent: async () => null,
      clearFile: async (submissionId: string) => {
        calls.clearedFiles.push(submissionId);
      },
    } as unknown as SubmissionRepository;

    const service = new SubmissionAppService(repository, catalog);
    return { service, calls };
  }

  test('deletePage verifies the assignment password before deleting the page', async () => {
    const { service, calls } = makeService();
    await service.deletePage('assignment-1', 'page-1', student, 'secret');
    expect(calls.verified).toEqual([{ assignmentId: 'assignment-1', password: 'secret' }]);
    expect(calls.deletedPages).toEqual(['page-1']);
  });

  test('deleteFile verifies the password before clearing a file submission', async () => {
    const { service, calls } = makeService();
    await service.deleteFile('assignment-1', student, 'secret');
    expect(calls.verified).toEqual([{ assignmentId: 'assignment-1', password: 'secret' }]);
  });
});
