import type {
  AttemptGrade,
  AttemptQuestionSnapshot,
  AttemptSummary,
  GradedResponse,
  SubmittedAnswer,
} from 'app-domain';
import { storageAdapter } from 'app-frontend';
import type { Id } from 'app-shared';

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
  id: Id;
  classId: Id;
  studentId: Id;
  midtermId: Id | null;
  subjectId: Id | null;
  chapterId: Id | null;
  assignmentId: Id | null;
  startedAt: string;
  submittedAt: string | null;
  expiresAt: string;
  questionCount: number;
  /** Full snapshots including answers: guest grading happens on this device. */
  questions: AttemptQuestionSnapshot[];
  /** Display labels for the topic ids used as `categoryId`. */
  categoryNames: Record<string, string>;
  draftAnswers: SubmittedAnswer[];
  /** Saved question position (0-based). Absent on records from older app versions. */
  currentIndex?: number;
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
    // Do not pretend a write succeeded: silently dropping the record leaves
    // the UI showing a session that autosave/submit can no longer find.
    throw new Error('Could not save this attempt on this device. Free some storage and try again.');
  }
}

export async function putGuestAttempt(record: GuestAttemptRecord): Promise<void> {
  const records = readAll().filter((entry) => entry.id !== record.id);
  records.push(record);
  writeAll(records);
}

/**
 * Synchronous read-modify-write of one record. Autosave and submit each
 * re-read the whole list before writing; doing that across an `await` lets a
 * late autosave replace a just-submitted record. Keeping the mutation in one
 * synchronous step makes the two operations atomic with respect to each other.
 */
export function updateGuestAttempt(
  id: Id,
  update: (record: GuestAttemptRecord) => GuestAttemptRecord,
): GuestAttemptRecord | null {
  const records = readAll();
  const index = records.findIndex((entry) => entry.id === id);
  const current = records[index];
  if (!current) return null;
  const next = update(current);
  records[index] = next;
  writeAll(records);
  return next;
}

export async function getGuestAttempt(id: Id): Promise<GuestAttemptRecord | null> {
  return readAll().find((entry) => entry.id === id) ?? null;
}

export async function listGuestAttempts(): Promise<GuestAttemptRecord[]> {
  return [...readAll()].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export async function deleteGuestAttempt(id: Id): Promise<void> {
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
