import type {
  AttemptGrade,
  AttemptQuestionSnapshot,
  AttemptSummary,
  GradedResponse,
  SubmittedAnswer,
} from 'app-domain';
import type { Id } from 'app-shared';

/**
 * Guest data never leaves the browser. IndexedDB is the primary store because
 * attempts contain full question snapshots and offline downloads contain file
 * bytes; localStorage is only a fallback for attempts when IndexedDB is
 * unavailable (some private-browsing modes).
 */
const DB_NAME = 'go-quiz-guest-data';
const DB_VERSION = 1;
const ATTEMPTS = 'attempts';
const DOWNLOADS = 'downloads';
const FALLBACK_ATTEMPTS_KEY = 'go-quiz:guest-attempts';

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
  /** Full snapshots including answers: guest grading happens in this browser. */
  questions: AttemptQuestionSnapshot[];
  /** Display labels for the topic ids used as `categoryId`. */
  categoryNames: Record<string, string>;
  draftAnswers: SubmittedAnswer[];
  /** Saved question position (0-based). Absent on records from older app versions. */
  currentIndex?: number;
  grade: AttemptGrade | null;
}

export interface GuestDownload {
  id: Id;
  chapterId: Id;
  title: string;
  fileName: string;
  mimeType: string;
  bytes: ArrayBuffer;
  savedAt: string;
}

function canUseIndexedDb(): boolean {
  return typeof window !== 'undefined' && 'indexedDB' in window;
}

function openDb(): Promise<IDBDatabase | null> {
  if (!canUseIndexedDb()) return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (db: IDBDatabase | null) => {
      if (settled) return;
      settled = true;
      resolve(db);
    };
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(ATTEMPTS)) {
          db.createObjectStore(ATTEMPTS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(DOWNLOADS)) {
          db.createObjectStore(DOWNLOADS, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => finish(request.result);
      request.onerror = () => finish(null);
      request.onblocked = () => finish(null);
    } catch {
      finish(null);
    }
  });
}

async function withStore<T>(
  name: string,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest,
): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(name, mode);
      const request = run(tx.objectStore(name));
      let result: unknown;
      request.onsuccess = () => {
        result = request.result;
      };
      request.onerror = () => reject(request.error ?? new Error('Guest storage failed.'));
      tx.oncomplete = () => resolve(result as T);
      tx.onerror = () => reject(tx.error ?? new Error('Guest storage failed.'));
      tx.onabort = () => reject(tx.error ?? new Error('Guest storage was aborted.'));
    });
  } catch {
    return null;
  } finally {
    db.close();
  }
}

function readFallbackAttempts(): GuestAttemptRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(FALLBACK_ATTEMPTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as GuestAttemptRecord[]) : [];
  } catch {
    return [];
  }
}

function writeFallbackAttempts(records: GuestAttemptRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FALLBACK_ATTEMPTS_KEY, JSON.stringify(records));
  } catch {
    // Quota exceeded/blocked: guest data cannot be persisted on this device.
  }
}

export async function putGuestAttempt(record: GuestAttemptRecord): Promise<void> {
  const stored = await withStore<void>(ATTEMPTS, 'readwrite', (store) => store.put(record));
  if (stored === null) {
    const records = readFallbackAttempts().filter((entry) => entry.id !== record.id);
    records.push(record);
    writeFallbackAttempts(records);
  }
}

export async function getGuestAttempt(id: Id): Promise<GuestAttemptRecord | null> {
  const record = await withStore<GuestAttemptRecord | undefined>(ATTEMPTS, 'readonly', (store) =>
    store.get(id),
  );
  if (record !== null) return record ?? null;
  return readFallbackAttempts().find((entry) => entry.id === id) ?? null;
}

export async function listGuestAttempts(): Promise<GuestAttemptRecord[]> {
  const records = await withStore<GuestAttemptRecord[]>(ATTEMPTS, 'readonly', (store) =>
    store.getAll(),
  );
  const rows = records ?? readFallbackAttempts();
  return [...rows].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export async function deleteGuestAttempt(id: Id): Promise<void> {
  const removed = await withStore<void>(ATTEMPTS, 'readwrite', (store) => store.delete(id));
  if (removed === null) {
    writeFallbackAttempts(readFallbackAttempts().filter((entry) => entry.id !== id));
  }
}

export async function putGuestDownload(download: GuestDownload): Promise<boolean> {
  const stored = await withStore<IDBValidKey>(DOWNLOADS, 'readwrite', (store) =>
    store.put(download),
  );
  return stored !== null;
}

export async function getGuestDownload(id: Id): Promise<GuestDownload | null> {
  const record = await withStore<GuestDownload | undefined>(DOWNLOADS, 'readonly', (store) =>
    store.get(id),
  );
  return record ?? null;
}

export async function listGuestDownloads(): Promise<GuestDownload[]> {
  const records = await withStore<GuestDownload[]>(DOWNLOADS, 'readonly', (store) =>
    store.getAll(),
  );
  return [...(records ?? [])].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export async function deleteGuestDownload(id: Id): Promise<void> {
  await withStore<void>(DOWNLOADS, 'readwrite', (store) => store.delete(id));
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
