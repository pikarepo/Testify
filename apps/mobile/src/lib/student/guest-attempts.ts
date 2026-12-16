import type {
  AttemptQuestionSnapshot,
  AttemptState,
  AttemptSummary,
  ProfileSnapshot,
  ResponseFact,
  StudentProgress,
  StudentReport,
} from 'app-domain';
import { AnalyticsAggregate, Attempt, ProgressAggregate, selectCurrentMidterm } from 'app-domain';
import {
  type AttemptDetail,
  catalogService,
  type PracticeQuestion,
  quizService,
  type SavedProgress,
  type StartAttemptInput,
  type StartedAttempt,
  type StartedQuestion,
  type SubmittedAttempt,
} from 'app-frontend';
import type { Id, saveProgressType, submitAttemptType } from 'app-shared';
import {
  deleteGuestAttempt,
  type GuestAttemptRecord,
  getGuestAttempt,
  guestAttemptResponses,
  guestAttemptSummary,
  listGuestAttempts,
  putGuestAttempt,
  updateGuestAttempt,
} from './guest-store';

/**
 * Guest grading reuses the domain aggregate and report builders, so a locally
 * graded attempt has the same percentages, concept buckets and per-format
 * breakdown as a server attempt. Questions are selected by the API from the
 * class verified by the enrollment code; nothing is recorded server-side.
 */
/** Fallback only; the API's per-question setting wins when present. */
const DEFAULT_SECONDS_PER_QUESTION = 60;
const LATE_GRACE_MS = 60_000;
const MAX_GRADED_ATTEMPTS = 3;

export interface GuestStartInput extends StartAttemptInput {
  classId: Id;
  assignmentId?: Id;
}

function guestStudentId(classId: Id): string {
  return `guest:${classId}`;
}

/** React Native has no `crypto.randomUUID`; this only needs to be unique on the device. */
function newAttemptId(): string {
  return `guest-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function guestProfile(classId: Id, className = 'Guest student'): ProfileSnapshot {
  return {
    id: guestStudentId(classId),
    email: '',
    fullName: className,
    role: 'student',
    createdAt: new Date(0).toISOString(),
    classId,
    semesterId: null,
  };
}

function toQuestionSnapshot(question: PracticeQuestion): AttemptQuestionSnapshot {
  return {
    questionId: question.id,
    categoryId: question.categoryId,
    subjectId: question.subjectId,
    chapterId: question.chapterId,
    topicId: question.topicId,
    concept: question.concept,
    difficulty: question.difficulty,
    type: question.type,
    questionKind: question.questionKind,
    expectedAnswer: question.expectedAnswer ?? null,
    answerHint: question.answerHint ?? null,
    prompt: question.prompt,
    options: [...question.options],
    correctOption: question.correctOption,
    imageUrl: question.imageUrl ?? null,
    attachmentUrl: question.attachmentUrl ?? null,
    attachmentTitle: question.attachmentTitle ?? null,
  };
}

/** The UI receives `StartedQuestion`; answers stay in the local record only. */
function toStartedQuestion(question: AttemptQuestionSnapshot): StartedQuestion {
  return {
    id: question.questionId,
    categoryId: question.categoryId,
    subjectId: question.subjectId,
    chapterId: question.chapterId,
    topicId: question.topicId,
    concept: question.concept,
    difficulty: question.difficulty,
    type: question.type ?? 'conceptual',
    questionKind: question.questionKind,
    prompt: question.prompt,
    options: [...question.options],
    imageUrl: question.imageUrl ?? null,
    attachmentUrl: question.attachmentUrl ?? null,
    attachmentTitle: question.attachmentTitle ?? null,
  };
}

/**
 * `submitted` is the class-wide count: remaining attempts belong to the class,
 * not to one record, so counting only this attempt always reported 2 or 3.
 */
function toStartedAttempt(record: GuestAttemptRecord, submitted: number): StartedAttempt {
  return {
    id: record.id,
    startedAt: record.startedAt,
    expiresAt: record.expiresAt,
    questionCount: record.questionCount,
    remainingAttempts: Math.max(0, MAX_GRADED_ATTEMPTS - submitted),
    draftAnswers: record.draftAnswers,
    currentIndex: record.currentIndex ?? 0,
    questions: record.questions.map(toStartedQuestion),
  };
}

function recordState(record: GuestAttemptRecord): AttemptState {
  return {
    id: record.id,
    studentId: record.studentId,
    status: record.submittedAt ? 'submitted' : 'in_progress',
    questions: record.questions,
    startedAt: new Date(record.startedAt),
    submittedAt: record.submittedAt ? new Date(record.submittedAt) : null,
    expiresAt: new Date(record.expiresAt),
    draftAnswers: record.draftAnswers,
    currentIndex: record.currentIndex ?? 0,
    grade: record.grade,
  };
}

function submittedCount(records: GuestAttemptRecord[]): number {
  return records.filter((record) => record.submittedAt).length;
}

function assertWithinDeadline(record: GuestAttemptRecord, action: string): void {
  if (Date.now() > Date.parse(record.expiresAt) + LATE_GRACE_MS) {
    throw new Error(`The time limit for this attempt has passed; it can no longer be ${action}.`);
  }
}

async function classRecords(classId: Id): Promise<GuestAttemptRecord[]> {
  return (await listGuestAttempts()).filter((record) => record.classId === classId);
}

export async function getGuestActiveAttempt(classId: Id): Promise<StartedAttempt | null> {
  const records = await classRecords(classId);
  const active = records
    .filter((record) => !record.submittedAt)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
  return active ? toStartedAttempt(active, submittedCount(records)) : null;
}

export async function startGuestAttempt(input: GuestStartInput): Promise<StartedAttempt> {
  if (await getGuestActiveAttempt(input.classId)) {
    throw new Error('Finish or discard the attempt in progress before starting a new one.');
  }
  const records = await classRecords(input.classId);
  if (submittedCount(records) >= MAX_GRADED_ATTEMPTS) {
    throw new Error(
      `You have used all ${MAX_GRADED_ATTEMPTS} graded attempts for this class. Ask your instructor.`,
    );
  }
  if (input.questionCount < 1 || input.questionCount > 100) {
    throw new Error('Choose between 1 and 100 questions.');
  }

  // The API selects from the guest's verified class only; the device never
  // chooses a class id for the request.
  const practice = await quizService.getPractice({
    count: input.questionCount,
    categoryIds: input.categoryIds,
    subjectId: input.subjectId,
    chapterId: input.chapterId,
    topicIds: input.topicIds,
    midtermId: input.midtermId,
    questionKinds: input.questionKinds,
    types: input.types,
    difficultyMode: input.difficultyMode,
  });
  if (practice.questions.length === 0) {
    throw new Error('No questions are available for this selection.');
  }

  const questions = practice.questions.map(toQuestionSnapshot);
  const startedAt = new Date();
  const secondsPerQuestion = practice.secondsPerQuestion ?? DEFAULT_SECONDS_PER_QUESTION;
  const expiresAt = new Date(
    startedAt.getTime() + practice.questions.length * secondsPerQuestion * 1_000,
  );
  const attempt = Attempt.start({
    id: newAttemptId(),
    studentId: guestStudentId(input.classId),
    questions,
    startedAt,
    expiresAt,
  });
  const state = attempt.snapshot;
  const record: GuestAttemptRecord = {
    id: state.id,
    classId: input.classId,
    studentId: state.studentId,
    midtermId: input.midtermId ?? null,
    subjectId: input.subjectId ?? null,
    chapterId: input.chapterId ?? null,
    assignmentId: input.assignmentId ?? null,
    startedAt: state.startedAt.toISOString(),
    submittedAt: null,
    expiresAt: expiresAt.toISOString(),
    questionCount: state.questions.length,
    questions: state.questions,
    categoryNames: Object.fromEntries(
      practice.questions.map((question) => [question.categoryId, question.categoryName]),
    ),
    draftAnswers: [],
    grade: null,
  };
  await putGuestAttempt(record);
  return toStartedAttempt(record, submittedCount(records));
}

export async function saveGuestProgress(
  attemptId: Id,
  dto: saveProgressType,
): Promise<SavedProgress> {
  const record = updateGuestAttempt(attemptId, (current) => {
    // A late autosave must never replace a submitted record with a draft.
    if (current.submittedAt) throw new Error('This attempt has already been submitted.');
    assertWithinDeadline(current, 'saved');
    const restored = Attempt.restore(recordState(current));
    const draft = restored.saveDraft(dto.answers, new Date(), dto.currentIndex);
    return { ...current, draftAnswers: draft, currentIndex: restored.currentIndex };
  });
  if (!record) throw new Error('This attempt is no longer stored on this device.');

  const answeredCount = record.draftAnswers.filter(
    (answer) => answer.selectedOption != null || Boolean(answer.answerText?.trim()),
  ).length;
  return { savedAt: new Date().toISOString(), answeredCount };
}

export async function submitGuestAttempt(
  attemptId: Id,
  dto: submitAttemptType,
): Promise<SubmittedAttempt> {
  const record = updateGuestAttempt(attemptId, (current) => {
    if (current.submittedAt) throw new Error('This attempt has already been submitted.');
    // A final submission is accepted after the client deadline (reopening a
    // suspended app must not strand an in-progress attempt). Only autosave is
    // blocked past the grace window.
    const submittedAt = new Date();
    const grade = Attempt.restore(recordState(current)).submit(dto.answers, submittedAt);
    return {
      ...current,
      draftAnswers: [],
      grade,
      submittedAt: submittedAt.toISOString(),
    };
  });
  if (!record) throw new Error('This attempt is no longer stored on this device.');
  if (!record.grade) throw new Error('This attempt could not be graded.');
  return { ...record.grade, attemptId };
}

export async function abandonGuestAttempt(attemptId: Id): Promise<AttemptSummary> {
  const record = await getGuestAttempt(attemptId);
  if (!record) throw new Error('This attempt is not stored on this device.');
  const summary = guestAttemptSummary(record);
  // Guest attempts are personal device data, not an audit trail: discarding
  // the local record is the whole operation.
  await deleteGuestAttempt(attemptId);
  return summary;
}

export async function listGuestAttemptSummaries(
  classId: Id,
  midtermId?: Id,
): Promise<AttemptSummary[]> {
  return (await classRecords(classId))
    .filter((record) => !midtermId || record.midtermId === midtermId)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .map(guestAttemptSummary);
}

export async function getGuestAttemptDetail(classId: Id, attemptId: Id): Promise<AttemptDetail> {
  const record = await getGuestAttempt(attemptId);
  if (!record || record.classId !== classId) {
    throw new Error('This attempt is not stored for the selected class.');
  }
  return { attempt: guestAttemptSummary(record), responses: guestAttemptResponses(record) };
}

function responseFacts(records: GuestAttemptRecord[]): ResponseFact[] {
  return records.flatMap((record) =>
    guestAttemptResponses(record).map((response) => ({
      attemptId: record.id,
      studentId: record.studentId,
      questionId: response.questionId,
      categoryId: response.categoryId,
      concept: response.concept,
      difficulty: response.difficulty,
      isCorrect: response.isCorrect,
      timeSpentSeconds: response.timeSpentSeconds,
      submittedAt: record.submittedAt ?? record.startedAt,
      questionKind: response.questionKind,
      subjectId: record.subjectId,
      midtermId: record.midtermId,
      gradingStatus: response.gradingStatus,
      awardedMarks: response.awardedMarks,
      expectedAnswer: response.expectedAnswer,
    })),
  );
}

function categoryNames(records: GuestAttemptRecord[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const record of records) {
    for (const [id, name] of Object.entries(record.categoryNames)) {
      if (!names.has(id)) names.set(id, name);
    }
  }
  return names;
}

/** Report built entirely from this device's submitted guest attempts. */
export async function getGuestReport(classId: Id, midtermId?: Id): Promise<StudentReport> {
  const records = (await classRecords(classId)).filter(
    (record) => record.submittedAt && (!midtermId || record.midtermId === midtermId),
  );
  const attempts = records.map(guestAttemptSummary);
  const names = categoryNames(records);
  const categories = [
    ...new Set(records.flatMap((record) => Object.keys(record.categoryNames))),
  ].map((id) => ({
    id,
    name: names.get(id) ?? id,
    description: '',
    weightPercent: 0,
    sortOrder: 0,
  }));

  return AnalyticsAggregate.from({
    categories,
    attempts,
    responses: responseFacts(records),
  }).studentReport(guestProfile(classId));
}

/** Progress uses the public class catalog for scope and local attempts for data. */
export async function getGuestProgress(classId: Id): Promise<StudentProgress> {
  const allRecords = (await classRecords(classId)).filter((record) => record.submittedAt);
  const [subjects, midterms] = await Promise.all([
    catalogService.listSubjects(classId),
    catalogService.listMidterms({ classId }),
  ]);
  const midtermInputs = midterms.map((midterm) => ({
    id: midterm.id,
    name: midterm.name,
    position: midterm.position,
    isActive: midterm.isActive,
    subjectIds: midterm.subjectIds,
  }));
  const current = selectCurrentMidterm(midtermInputs);
  const records = current
    ? allRecords.filter((record) => record.midtermId === current.id)
    : allRecords;
  const visibleMidterms = current
    ? midtermInputs.filter((midterm) => midterm.id === current.id)
    : midtermInputs;

  const topics: { id: Id; subjectId: Id }[] = [];
  for (const subject of subjects) {
    try {
      const tree = await catalogService.getTree(subject.id);
      for (const chapter of tree.chapters) {
        for (const topic of chapter.topics) {
          topics.push({ id: topic.id, subjectId: subject.id });
        }
      }
    } catch {
      // A subject without a readable tree simply contributes no topic scope.
    }
  }

  return ProgressAggregate.from({
    attempts: records.map(guestAttemptSummary),
    responses: responseFacts(records),
    midterms: visibleMidterms,
    subjects: subjects.map((subject) => ({ id: subject.id, name: subject.name })),
    topics,
  }).studentProgress();
}
