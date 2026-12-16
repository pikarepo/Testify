import type { TestFixtures, TestIdentity } from '../config/test-identities';
import type { ApiClient, ApiResponse } from './api-client';
import { extractDataId } from './assertions';

export type AssignmentPayload = {
  title: string;
  description: string;
  classId: string;
  midtermId: string | null;
  studentId?: string | null;
  subjectId: string;
  chapterId: string | null;
  topicIds: string[];
  questionCount: number;
  questionKinds: string[];
  types: string[];
  difficultyMode: string;
  dueAt: string | null;
  isActive: boolean;
  isMarked: boolean;
  targetAll: boolean;
  studentIds: string[];
  paperUploadEnabled: boolean;
  assignmentType: 'quiz' | 'file_assignment';
  maxAttempts: number | null;
  accessPassword: string | null;
};

export function uniqueSuffix(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function uniqueEnrollmentCode(prefix = 'SEC'): string {
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${suffix}`;
}

export function futureDueAt(): string {
  return new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
}

export function buildAssignmentPayload(
  fixtures: TestFixtures,
  overrides: Partial<AssignmentPayload> = {},
): AssignmentPayload {
  return {
    title: `Security Test Assignment ${uniqueSuffix()}`,
    description: 'Synthetic security test assignment',
    classId: fixtures.classId,
    midtermId: fixtures.midtermId,
    studentId: null,
    subjectId: fixtures.subjectId,
    chapterId: fixtures.chapterId,
    topicIds: [fixtures.topicId],
    questionCount: 1,
    questionKinds: ['mcq'],
    types: ['conceptual'],
    difficultyMode: 'mixed',
    dueAt: futureDueAt(),
    isActive: true,
    isMarked: true,
    targetAll: true,
    studentIds: [],
    paperUploadEnabled: false,
    assignmentType: 'quiz',
    maxAttempts: null,
    accessPassword: null,
    ...overrides,
  };
}

export async function createAssignment(
  api: ApiClient,
  admin: TestIdentity,
  fixtures: TestFixtures,
  overrides: Partial<AssignmentPayload> = {},
): Promise<{ response: ApiResponse; assignmentId: string | null }> {
  const response = await api.post(
    '/catalog/assignments',
    buildAssignmentPayload(fixtures, overrides),
    {
      identity: admin,
    },
  );

  return { response, assignmentId: extractDataId(response) };
}

export async function deleteAssignment(
  api: ApiClient,
  admin: TestIdentity,
  assignmentId: string,
): Promise<void> {
  await api.delete(`/catalog/assignments/${encodeURIComponent(assignmentId)}`, undefined, {
    identity: admin,
  });
}
