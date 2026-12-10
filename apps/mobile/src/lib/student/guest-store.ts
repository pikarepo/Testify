import type {
  AttemptGrade,
  AttemptQuestionSnapshot,
  AttemptSummary,
  GradedResponse,
  SubmittedAnswer,
} from 'app-domain';
import { storageAdapter } from 'app-frontend';

/**
 * Guest attempts are stored on this device only, in the same SQLite-backed
 * key/value store the app already uses for the guest class and session. They
 * are never sent to the API and never merge into an account.
 *
 * The whole list lives under one key because autosave rewrites a single
 * record; the list is short (a handful of graded attempts per device) and each
 * record carries the question snapshots needed to grade offline.
 */
const ATTEMPTS_KEY = 'go-quiz:guest-attempts';

export interface GuestAttemptRecord {
  id: string;
  classId: string;
  studentId: string;
  midtermId: string | null;
  subjectId: string | null;
  chapterId: string | null;
  assignmentId: string | null;
  startedAt: string;
  submittedAt: string | null;
  expiresAt: string;
  questionCount: number;
  /** Full snapshots including answers: guest grading happens on this device. */
  questions: AttemptQuestionSnapshot[];
  /** Display labels for the topic ids used as `categoryId`. */
  categoryNames: Record<string, string>;
  draftAnswers: SubmittedAnswer[];
  grade: AttemptGrade | null;
}

function isRecord(value: unknown): value is GuestAttemptRecord {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.id === 'string' &&
    typeof row.classId === 'string' &&
    typeof row.startedAt === 'string' &&
    Array.isArray(row.questions)
  );
}

function readAll(): GuestAttemptRecord[] {
  const raw = storageAdapter.getItem(ATTEMPTS_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isRecord) : [];
  } catch {
    return [];
  }
}

function writeAll(records: GuestAttemptRecord[]): void {
  try {
    storageAdapter.setItem(ATTEMPTS_KEY, JSON.stringify(records));
  } catch {
    // A full/blocked store behaves like an empty one; the session still works
    // in memory for the screens that already hold the attempt.
  }
}

export async function putGuestAttempt(record: GuestAttemptRecord): Promise<void> {
  const records = readAll().filter((entry) => entry.id !== record.id);
  records.push(record);
  writeAll(records);
}

export async function getGuestAttempt(id: string): Promise<GuestAttemptRecord | null> {
  return readAll().find((entry) => entry.id === id) ?? null;
}

export async function listGuestAttempts(): Promise<GuestAttemptRecord[]> {
  return [...readAll()].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export async function deleteGuestAttempt(id: string): Promise<void> {
  writeAll(readAll().filter((entry) => entry.id !== id));
}

/** Summaries are derived locally; nothing is fetched or synced. */
export function guestAttemptSummary(record: GuestAttemptRecord): AttemptSummary {
  const grade = record.grade;
  return {
    id: record.id,
    studentId: record.studentId,
    status: record.submittedAt ? 'submitted' : 'in_progress',
    questionCount: record.questionCount,
    correctCount: grade?.correctCount ?? 0,
    wrongCount: grade?.wrongCount ?? 0,
    unansweredCount: grade?.unansweredCount ?? 0,
    percentage: grade?.percentage ?? 0,
    pendingReviewCount: grade?.pendingReviewCount ?? 0,
    subjectId: record.subjectId,
    midtermId: record.midtermId,
    assignmentId: record.assignmentId,
    startedAt: record.startedAt,
    submittedAt: record.submittedAt,
    durationSeconds: grade?.durationSeconds ?? 0,
    expiresAt: record.expiresAt,
    voidedAt: null,
    voidReason: null,
    extendedSeconds: 0,
  };
}

export function guestAttemptResponses(record: GuestAttemptRecord): GradedResponse[] {
  return record.grade?.responses ?? [];
}
