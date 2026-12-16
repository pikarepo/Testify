'use client';

import {
  catalogService,
  useAdminUsers,
  useAssignments,
  useCatalogMutation,
  useChapters,
  useClasses,
  useMidterms,
  useSubjects,
  useTopics,
} from 'app-frontend';
import type {
  AssignmentType,
  CatalogChapter,
  CatalogTopic,
  DifficultyModeValue,
  Id,
  Midterm,
  QuestionKindValue,
  QuestionTypeValue,
  QuizAssignment,
} from 'app-shared';
import { Check, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { UploadProgress } from '@/components/ui/upload-progress';
import { ensureZipFile } from '@/lib/zip';
import {
  DIFFICULTY_MODES,
  fieldInput,
  normalizeQuestionType,
  QUESTION_KINDS,
  questionKindLabel,
  questionTypeLabel,
  Row,
  STYLE_OPTIONS,
  useAdminAction,
} from './admin-shared';
import { FileSubmissionsReview } from './file-submissions-review';
import { PaperReview } from './paper-review';

interface AssignmentValues {
  title: string;
  description: string;
  classId: Id;
  midtermId: Id;
  studentId: Id;
  subjectId: Id;
  chapterId: Id;
  questionCount: string;
  dueAt: string;
  isActive: string;
  topicIds: Id[];
  questionKinds: QuestionKindValue[];
  types: QuestionTypeValue[];
  difficultyMode: DifficultyModeValue;
  isMarked: boolean;
  targetAll: boolean;
  studentIds: Id[];
  paperUploadEnabled: boolean;
  maxAttempts: string;
  /** Write-only; left blank on edit to keep the stored password. */
  accessPassword: string;
  clearPassword: boolean;
}

function emptyAssignment(): AssignmentValues {
  return {
    title: '',
    description: '',
    classId: '',
    midtermId: '',
    studentId: '',
    subjectId: '',
    chapterId: '',
    questionCount: '30',
    dueAt: '',
    isActive: 'true',
    topicIds: [],
    questionKinds: [],
    types: [],
    difficultyMode: 'mixed',
    isMarked: true,
    targetAll: true,
    studentIds: [],
    paperUploadEnabled: false,
    maxAttempts: '',
    accessPassword: '',
    clearPassword: false,
  };
}

function assignmentValues(assignment: QuizAssignment): AssignmentValues {
  return {
    title: assignment.title,
    description: assignment.description,
    classId: assignment.classId,
    midtermId: assignment.midtermId ?? '',
    studentId: assignment.studentId ?? '',
    subjectId: assignment.subjectId,
    chapterId: assignment.chapterId ?? '',
    questionCount: String(assignment.questionCount),
    dueAt: assignment.dueAt
      ? new Date(
          new Date(assignment.dueAt).getTime() -
            new Date(assignment.dueAt).getTimezoneOffset() * 60_000,
        )
          .toISOString()
          .slice(0, 16)
      : '',
    isActive: String(assignment.isActive),
    topicIds: [...assignment.topicIds],
    questionKinds: [...(assignment.questionKinds ?? [])],
    types: [...(assignment.types ?? [])].map(normalizeQuestionType),
    difficultyMode: assignment.difficultyMode ?? 'mixed',
    isMarked: assignment.isMarked ?? true,
    targetAll: assignment.targetAll ?? true,
    studentIds: [...(assignment.studentIds ?? [])],
    paperUploadEnabled: assignment.paperUploadEnabled ?? false,
    maxAttempts: assignment.maxAttempts != null ? String(assignment.maxAttempts) : '',
    accessPassword: '',
    clearPassword: false,
  };
}

function assignmentPayload(
  values: AssignmentValues,
  kind: AssignmentType,
): Record<string, unknown> {
  const isFile = kind === 'file_assignment';
  return {
    assignmentType: kind,
    maxAttempts: isFile ? null : values.maxAttempts.trim() ? Number(values.maxAttempts) : null,
    title: values.title,
    description: values.description,
    classId: values.classId,
    midtermId: values.midtermId || null,
    studentId: values.studentId || null,
    subjectId: values.subjectId,
    chapterId: isFile ? null : values.chapterId || null,
    topicIds: isFile ? [] : values.topicIds,
    questionKinds: isFile ? [] : values.questionKinds,
    types: isFile ? [] : values.types.map(normalizeQuestionType),
    difficultyMode: values.difficultyMode,
    questionCount: Number(values.questionCount),
    dueAt: values.dueAt ? new Date(values.dueAt).toISOString() : null,
    isActive: values.isActive === 'true',
    isMarked: values.isMarked,
    targetAll: values.targetAll,
    studentIds: values.targetAll ? [] : values.studentIds,
    paperUploadEnabled: isFile ? false : values.paperUploadEnabled,
    ...(values.accessPassword.trim()
      ? { accessPassword: values.accessPassword.trim() }
      : values.clearPassword
        ? { accessPassword: null }
        : {}),
  };
}

/** Keep midterm, subject, chapter and topic selection consistent on save. */
function assignmentScopeError(
  values: AssignmentValues,
  midterms: Midterm[],
  chapters: CatalogChapter[],
  topics: CatalogTopic[],
): string | null {
  const midterm = midterms.find((item) => item.id === values.midtermId);
  if (midterm) {
    if (midterm.subjectIds.length && !midterm.subjectIds.includes(values.subjectId)) {
      return 'Choose a subject that belongs to the selected midterm.';
    }
    if (
      values.chapterId &&
      midterm.chapterIds.length &&
      !midterm.chapterIds.includes(values.chapterId)
    ) {
      return 'Choose a chapter that belongs to the selected midterm.';
    }
  }
  if (values.chapterId) {
    const chapter = chapters.find((item) => item.id === values.chapterId);
    if (chapter && chapter.subjectId !== values.subjectId) {
      return 'Choose a chapter that belongs to the selected subject.';
    }
  }
  for (const topicId of values.topicIds) {
    const topic = topics.find((item) => item.id === topicId);
    if (!topic) return 'A selected topic is no longer available.';
    if (values.chapterId && topic.chapterId !== values.chapterId) {
      return 'Every selected topic must belong to the selected chapter.';
    }
    if (!values.chapterId) {
      const owner = chapters.find((item) => item.id === topic.chapterId);
      if (owner && owner.subjectId !== values.subjectId) {
        return 'Every selected topic must belong to the selected subject.';
      }
    }
  }
  return null;
}

function AssignmentFields({
  value,
  onChange,
  hasPassword = false,
  kind = 'quiz',
}: {
  value: AssignmentValues;
  onChange: (next: AssignmentValues) => void;
  /** Editing an assignment that already has a stored access password. */
  hasPassword?: boolean;
  kind?: AssignmentType;
}) {
  const isFile = kind === 'file_assignment';
  const { data: classes = [] } = useClasses();
  const { data: midterms = [] } = useMidterms();
  const { data: users = [] } = useAdminUsers();
  const { data: chapters = [] } = useChapters(value.subjectId || undefined);
  const { data: topics = [] } = useTopics({
    subjectId: value.subjectId || undefined,
    chapterId: value.chapterId || undefined,
  });
  const selectedMidterm = midterms.find((midterm) => midterm.id === value.midtermId);
  const subjects = useSubjects().data ?? [];
  const midtermSubjectIds = selectedMidterm?.subjectIds.length
    ? new Set(selectedMidterm.subjectIds)
    : null;
  const midtermChapterIds = selectedMidterm?.chapterIds.length
    ? new Set(selectedMidterm.chapterIds)
    : null;
  const availableSubjects = midtermSubjectIds
    ? subjects.filter((subject) => midtermSubjectIds.has(subject.id))
    : subjects;
  const availableChapters = midtermChapterIds
    ? chapters.filter((chapter) => midtermChapterIds.has(chapter.id))
    : chapters;
  const students = users.filter(
    (user) => user.role === 'student' && user.classId === value.classId,
  );

  return (
    <div className="grid w-full gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label className="flex flex-col gap-1 text-sm text-muted-foreground">
        <span>{isFile ? 'Assignment title' : 'Quiz title'}</span>
        <input
          className={fieldInput}
          value={value.title}
          placeholder={isFile ? 'Assignment title' : 'Quiz title'}
          onChange={(event) => onChange({ ...value, title: event.target.value })}
          required
        />
      </label>
      <label className="flex flex-col gap-1 text-sm text-muted-foreground">
        <span>Class</span>
        <select
          className={fieldInput}
          value={value.classId}
          onChange={(event) => onChange({ ...value, classId: event.target.value, studentId: '' })}
          required
        >
          <option value="">Choose class</option>
          {classes.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm text-muted-foreground">
        <span>Midterm</span>
        <select
          className={fieldInput}
          value={value.midtermId}
          onChange={(event) =>
            onChange({
              ...value,
              midtermId: event.target.value,
              subjectId: '',
              chapterId: '',
              topicIds: [],
            })
          }
        >
          <option value="">No midterm</option>
          {midterms.map((midterm) => (
            <option key={midterm.id} value={midterm.id}>
              {midterm.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm text-muted-foreground">
        <span>Student</span>
        <select
          className={fieldInput}
          value={value.studentId}
          onChange={(event) => onChange({ ...value, studentId: event.target.value })}
        >
          <option value="">Whole class</option>
          {students.map((student) => (
            <option key={student.id} value={student.id}>
              {student.fullName || student.email}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm text-muted-foreground">
        <span>Subject</span>
        <select
          className={fieldInput}
          value={value.subjectId}
          onChange={(event) =>
            onChange({ ...value, subjectId: event.target.value, chapterId: '', topicIds: [] })
          }
          required
        >
          <option value="">Choose subject</option>
          {availableSubjects.map((subject) => (
            <option key={subject.id} value={subject.id}>
              {subject.name}
            </option>
          ))}
        </select>
      </label>
      {!isFile ? (
        <>
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            <span>Chapter</span>
            <select
              className={fieldInput}
              value={value.chapterId}
              onChange={(event) =>
                onChange({ ...value, chapterId: event.target.value, topicIds: [] })
              }
            >
              <option value="">Whole subject</option>
              {availableChapters.map((chapter) => (
                <option key={chapter.id} value={chapter.id}>
                  {chapter.title}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            <span>Questions (1-100)</span>
            <input
              className={fieldInput}
              type="number"
              min="1"
              max="200"
              value={value.questionCount}
              onChange={(event) => onChange({ ...value, questionCount: event.target.value })}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            <span>Attempts for each student</span>
            <input
              className={fieldInput}
              type="number"
              min="1"
              max="50"
              value={value.maxAttempts}
              onChange={(event) => onChange({ ...value, maxAttempts: event.target.value })}
              placeholder="Standard limit"
            />
          </label>
        </>
      ) : null}
      <label className="flex flex-col gap-1 text-sm text-muted-foreground">
        <span>{isFile ? 'Due date and time (required)' : 'Due date'}</span>
        <input
          className={fieldInput}
          type="datetime-local"
          value={value.dueAt}
          onChange={(event) => onChange({ ...value, dueAt: event.target.value })}
        />
      </label>
      {!isFile ? (
        <label className="flex flex-col gap-1 text-sm text-muted-foreground">
          <span>Difficulty mode</span>
          <select
            className={fieldInput}
            value={value.difficultyMode}
            onChange={(event) =>
              onChange({ ...value, difficultyMode: event.target.value as DifficultyModeValue })
            }
          >
            {DIFFICULTY_MODES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label className="flex flex-col gap-1 text-sm text-muted-foreground">
        <span>Status</span>
        <select
          className={fieldInput}
          value={value.isActive}
          onChange={(event) => onChange({ ...value, isActive: event.target.value })}
        >
          <option value="true">Active</option>
          <option value="false">Inactive</option>
        </select>
      </label>
      <label className="flex min-h-11 items-center gap-2 self-end rounded-lg border border-border px-3 py-2.5 text-sm">
        <input
          type="checkbox"
          className="size-4"
          checked={value.isMarked}
          onChange={(event) => onChange({ ...value, isMarked: event.target.checked })}
        />
        Marked assessment
      </label>
      {!isFile ? (
        <label className="flex min-h-11 items-center gap-2 self-end rounded-lg border border-border px-3 py-2.5 text-sm">
          <input
            type="checkbox"
            className="size-4"
            checked={value.paperUploadEnabled}
            onChange={(event) => onChange({ ...value, paperUploadEnabled: event.target.checked })}
          />
          Accept paper uploads
        </label>
      ) : null}
      <label className="flex flex-col gap-1 text-sm text-muted-foreground">
        <span>Assign to</span>
        <select
          className={fieldInput}
          value={value.targetAll ? 'all' : 'selected'}
          onChange={(event) => onChange({ ...value, targetAll: event.target.value === 'all' })}
        >
          <option value="all">Whole class</option>
          <option value="selected">Selected students</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm text-muted-foreground">
        <span>Access password</span>
        <input
          className={fieldInput}
          type="password"
          autoComplete="new-password"
          value={value.accessPassword}
          placeholder={hasPassword ? 'Leave blank to keep current' : 'No password'}
          onChange={(event) => onChange({ ...value, accessPassword: event.target.value })}
        />
      </label>
      {hasPassword ? (
        <label className="flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 py-2.5 text-sm">
          <input
            type="checkbox"
            className="size-4"
            checked={value.clearPassword}
            onChange={(event) => onChange({ ...value, clearPassword: event.target.checked })}
          />
          Remove current password
        </label>
      ) : null}
      {!value.targetAll ? (
        <div className="space-y-2 sm:col-span-2 lg:col-span-4">
          <p className="text-sm text-muted-foreground">
            Students who receive this {isFile ? 'assignment' : 'quiz'}
          </p>
          <div className="flex flex-wrap gap-2">
            {students.length === 0 ? (
              <span className="text-sm text-muted-foreground">
                Choose a class with students first.
              </span>
            ) : (
              students.map((student) => {
                const checked = value.studentIds.includes(student.id);
                return (
                  <label
                    key={student.id}
                    className={`flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2.5 text-sm ${
                      checked ? 'border-primary bg-primary-soft text-primary' : 'border-border'
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="size-4"
                      checked={checked}
                      onChange={() =>
                        onChange({
                          ...value,
                          studentIds: checked
                            ? value.studentIds.filter((id) => id !== student.id)
                            : [...value.studentIds, student.id],
                        })
                      }
                    />
                    {student.fullName || student.email}
                  </label>
                );
              })
            )}
          </div>
        </div>
      ) : null}
      <label className="flex flex-col gap-1 text-sm text-muted-foreground sm:col-span-2 lg:col-span-4">
        <span>Description</span>
        <input
          className={fieldInput}
          value={value.description}
          placeholder="Description"
          onChange={(event) => onChange({ ...value, description: event.target.value })}
        />
      </label>
      {!isFile ? (
        <>
          <div className="space-y-2 sm:col-span-2">
            <p className="text-sm text-muted-foreground">
              Question kinds (none selected = all kinds)
            </p>
            <div className="flex flex-wrap gap-2">
              {QUESTION_KINDS.map((kind) => {
                const checked = value.questionKinds.includes(kind.value);
                return (
                  <button
                    key={kind.value}
                    type="button"
                    aria-pressed={checked}
                    onClick={() =>
                      onChange({
                        ...value,
                        questionKinds: checked
                          ? value.questionKinds.filter((item) => item !== kind.value)
                          : [...value.questionKinds, kind.value],
                      })
                    }
                    className={`flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2.5 text-sm ${
                      checked ? 'border-primary bg-primary-soft text-primary' : 'border-border'
                    }`}
                  >
                    {checked && <Check className="size-4" />}
                    {kind.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="space-y-2 sm:col-span-2">
            <p className="text-sm text-muted-foreground">
              Question styles (none selected = all styles)
            </p>
            <div className="flex flex-wrap gap-2">
              {STYLE_OPTIONS.map((style) => {
                const checked = value.types.includes(style.value);
                return (
                  <button
                    key={style.value}
                    type="button"
                    aria-pressed={checked}
                    onClick={() =>
                      onChange({
                        ...value,
                        types: checked
                          ? value.types.filter((item) => item !== style.value)
                          : [...value.types, style.value],
                      })
                    }
                    className={`flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2.5 text-sm ${
                      checked ? 'border-primary bg-primary-soft text-primary' : 'border-border'
                    }`}
                  >
                    {checked && <Check className="size-4" />}
                    {style.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="space-y-2 sm:col-span-2 lg:col-span-4">
            <p className="text-sm font-medium">Topics in this quiz</p>
            <div className="flex flex-wrap gap-2">
              {topics.length === 0 ? (
                <span className="text-sm text-muted-foreground">
                  {value.subjectId ? 'No topics in this scope.' : 'Choose a subject to see topics.'}
                </span>
              ) : (
                topics.map((topic) => {
                  const checked = value.topicIds.includes(topic.id);
                  return (
                    <label
                      key={topic.id}
                      className={`flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2.5 text-sm ${
                        checked ? 'border-primary bg-primary-soft text-primary' : 'border-border'
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="size-4"
                        checked={checked}
                        onChange={() =>
                          onChange({
                            ...value,
                            topicIds: checked
                              ? value.topicIds.filter((id) => id !== topic.id)
                              : [...value.topicIds, topic.id],
                          })
                        }
                      />
                      {topic.title}
                    </label>
                  );
                })
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

const TEACHER_FILE_ACCEPT =
  '.pdf,.docx,.xlsx,.pptx,.doc,.xls,.ppt,.odt,.png,.jpg,.jpeg,.webp,.gif,.txt,.csv,.rtf,.mp3,.wav,.mp4,.mov,.webm,.zip';

function AssignmentRow({ assignment, kind }: { assignment: QuizAssignment; kind: AssignmentType }) {
  const isFile = kind === 'file_assignment';
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState(() => assignmentValues(assignment));
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const action = useAdminAction();
  const { data: midterms = [] } = useMidterms();
  const { data: chapters = [] } = useChapters(values.subjectId || undefined);
  const { data: topics = [] } = useTopics({
    subjectId: values.subjectId || undefined,
    chapterId: values.chapterId || undefined,
  });
  const update = useCatalogMutation((input: { id: Id; patch: Record<string, unknown> }) =>
    catalogService.updateAssignment(input.id, input.patch),
  );
  const remove = useCatalogMutation(catalogService.deleteAssignment);
  const removeInstruction = useCatalogMutation(catalogService.removeInstructionFile);
  const uploadInstruction = useCatalogMutation(
    (input: { id: Id; file: File; onProgress?: (loaded: number, total: number) => void }) =>
      catalogService.uploadInstructionFile(input.id, input.file, {
        onProgress: input.onProgress,
      }),
  );

  async function uploadTeacherFile(file: File) {
    setUploadProgress(0);
    try {
      const prepared = await ensureZipFile(file);
      await uploadInstruction.mutateAsync(
        {
          id: assignment.id,
          file: prepared,
          onProgress: (loaded, total) => setUploadProgress(total > 0 ? (loaded / total) * 100 : 0),
        },
        {
          onSuccess: () =>
            action.done(
              prepared === file
                ? 'Teacher file uploaded.'
                : 'Teacher file compressed to ZIP and uploaded.',
            ),
        },
      );
    } catch (error) {
      action.fail(error);
    } finally {
      setUploadProgress(null);
    }
  }

  if (editing) {
    return (
      <div className="space-y-2 rounded-lg border border-primary/30 bg-primary-soft/30 p-3">
        <AssignmentFields
          value={values}
          onChange={setValues}
          hasPassword={Boolean(assignment.requiresPassword)}
          kind={kind}
        />
        <div className="flex gap-2">
          <Button
            className="min-h-11"
            size="sm"
            onClick={() => {
              const scopeError = assignmentScopeError(values, midterms, chapters, topics);
              if (scopeError) {
                action.fail(new Error(scopeError));
                return;
              }
              update.mutate(
                { id: assignment.id, patch: assignmentPayload(values, kind) },
                {
                  onError: action.fail,
                  onSuccess: () => {
                    setEditing(false);
                    action.done(isFile ? 'Assignment updated.' : 'Quiz updated.');
                  },
                },
              );
            }}
          >
            <Save /> Save
          </Button>
          <Button className="min-h-11" size="sm" variant="ghost" onClick={() => setEditing(false)}>
            <X /> Cancel
          </Button>
        </div>
      </div>
    );
  }

  return (
    <Row>
      <div className="min-w-0">
        <p className="text-sm font-medium">{assignment.title}</p>
        <p className="text-sm text-muted-foreground">
          {assignment.className ?? 'Class'} · {assignment.midtermName ?? 'No midterm'} ·{' '}
          {assignment.subjectName ?? 'Subject'} ·{' '}
          {assignment.studentName
            ? `${assignment.studentName} only`
            : assignment.targetAll
              ? 'whole class'
              : `${assignment.studentIds?.length ?? 0} selected students`}{' '}
          {assignment.assignmentType === 'file_assignment'
            ? assignment.instructionFileTitle
              ? ` · File: ${assignment.instructionFileTitle}`
              : ' · no teacher file'
            : ` · ${assignment.questionCount} questions${assignment.maxAttempts != null ? ` · ${assignment.maxAttempts} attempts` : ''}`}
          {assignment.chapterId ? ' · chapter scoped' : ''}
          {assignment.topicIds.length ? ` · ${assignment.topicIds.length} topics` : ''}
        </p>
        {assignment.assignmentType !== 'file_assignment' ? (
          <>
            <p className="text-sm text-muted-foreground">
              Kinds:{' '}
              {assignment.questionKinds?.length
                ? assignment.questionKinds.map(questionKindLabel).join(', ')
                : 'all'}
              {' · '}Difficulty mode: {assignment.difficultyMode ?? 'mixed'}
            </p>
            <p className="text-sm text-muted-foreground">
              Styles:{' '}
              {assignment.types?.length
                ? assignment.types.map(questionTypeLabel).join(', ')
                : 'all'}
            </p>
          </>
        ) : null}
        <p className="text-sm text-muted-foreground">
          {assignment.isMarked ? 'Marked' : 'Unmarked'} ·{' '}
          {assignment.paperUploadEnabled ? 'paper uploads on' : 'online only'} ·{' '}
          {assignment.requiresPassword ? 'password required' : 'no password'}
        </p>
        {assignment.dueAt && (
          <p className="text-sm text-muted-foreground">
            Due {new Date(assignment.dueAt).toLocaleString()}
          </p>
        )}
      </div>
      <div className="flex items-center gap-2">
        <Badge variant={assignment.isActive ? 'success' : 'muted'}>
          {assignment.isActive ? 'Active' : 'Inactive'}
        </Badge>
        <Button size="icon" variant="ghost" onClick={() => setEditing(true)}>
          <Pencil className="size-4" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          onClick={() => remove.mutate(assignment.id, { onError: action.fail })}
        >
          <Trash2 className="size-4" />
        </Button>
      </div>
      {isFile ? (
        <div className="w-full space-y-2 border-t border-border/60 pt-3">
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm text-muted-foreground">
              <span>
                {assignment.instructionFileTitle
                  ? `Teacher file: ${assignment.instructionFileTitle}`
                  : 'Upload teacher file'}
              </span>
              <input
                type="file"
                accept={TEACHER_FILE_ACCEPT}
                aria-label="Upload or replace teacher file"
                disabled={uploadInstruction.isPending}
                className="w-full max-w-md"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (file) void uploadTeacherFile(file);
                }}
              />
            </label>
            {assignment.instructionFileTitle ? (
              <Button
                variant="ghost"
                size="sm"
                disabled={removeInstruction.isPending || uploadInstruction.isPending}
                onClick={() =>
                  removeInstruction.mutate(assignment.id, {
                    onError: action.fail,
                    onSuccess: () => action.done('Teacher file removed.'),
                  })
                }
              >
                Remove file
              </Button>
            ) : null}
          </div>
          <UploadProgress
            value={uploadProgress}
            label="Compressing and uploading teacher file…"
            className="max-w-md"
          />
          <p className="text-xs text-muted-foreground">
            Safe files only, up to 50 MB. Files that are not ZIP archives are compressed to ZIP
            before upload.
          </p>
        </div>
      ) : null}
    </Row>
  );
}

export function AssignmentsPanel({ kind = 'quiz' }: { kind?: AssignmentType }) {
  const isFile = kind === 'file_assignment';
  const { data: allAssignments = [] } = useAssignments();
  const assignments = allAssignments.filter((item) => (item.assignmentType ?? 'quiz') === kind);
  const [values, setValues] = useState<AssignmentValues>(emptyAssignment);
  const [teacherFile, setTeacherFile] = useState<File | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [createProgress, setCreateProgress] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const action = useAdminAction();
  const create = useCatalogMutation(catalogService.createAssignment);
  const uploadTeacher = useCatalogMutation(
    (input: { id: Id; file: File; onProgress?: (loaded: number, total: number) => void }) =>
      catalogService.uploadInstructionFile(input.id, input.file, {
        onProgress: input.onProgress,
      }),
  );

  async function handleCreate() {
    if (isFile && !values.dueAt) {
      action.fail(new Error('Set a due date and time for this file assignment.'));
      return;
    }
    setCreating(true);
    setCreateProgress(null);
    try {
      const created = await create.mutateAsync(assignmentPayload(values, kind));
      if (isFile && teacherFile) {
        setCreateProgress(0);
        const prepared = await ensureZipFile(teacherFile);
        await uploadTeacher.mutateAsync({
          id: created.id,
          file: prepared,
          onProgress: (loaded, total) => setCreateProgress(total > 0 ? (loaded / total) * 100 : 0),
        });
      }
      if (isFile) {
        action.done(
          teacherFile
            ? 'File assignment created and teacher file uploaded.'
            : 'File assignment created. You can upload the teacher file from its row below.',
        );
      } else {
        action.done('Quiz created.');
      }
      setValues(emptyAssignment());
      setTeacherFile(null);
      setFormKey((current) => current + 1);
    } catch (error) {
      action.fail(error);
    } finally {
      setCreating(false);
      setCreateProgress(null);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{isFile ? 'Create a file assignment' : 'Create a quiz'}</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            key={formKey}
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              void handleCreate();
            }}
          >
            <AssignmentFields value={values} onChange={setValues} kind={kind} />
            {isFile ? (
              <div className="max-w-md space-y-2 border-t border-border/60 pt-3">
                <label className="flex flex-col gap-1 text-sm text-muted-foreground">
                  <span>Teacher file (optional)</span>
                  <input
                    type="file"
                    accept={TEACHER_FILE_ACCEPT}
                    onChange={(event) => setTeacherFile(event.target.files?.[0] ?? null)}
                    disabled={creating}
                    className="w-full"
                  />
                </label>
                <p className="text-xs text-muted-foreground">
                  Safe files only, up to 50 MB. Files that are not ZIP archives are compressed to
                  ZIP before upload.
                </p>
                <UploadProgress
                  value={createProgress}
                  label="Compressing and uploading teacher file…"
                />
              </div>
            ) : null}
            <Button
              type="submit"
              disabled={
                creating ||
                create.isPending ||
                uploadTeacher.isPending ||
                !values.title ||
                !values.classId ||
                !values.subjectId ||
                (isFile && !values.dueAt)
              }
            >
              <Plus /> {creating ? 'Saving…' : isFile ? 'Create assignment' : 'Create quiz'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{isFile ? 'File assignments' : 'Quizzes'}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {assignments.map((assignment) => (
            <AssignmentRow
              key={`${assignment.id}:${assignment.updatedAt}`}
              assignment={assignment}
              kind={kind}
            />
          ))}
          {assignments.length === 0 && (
            <p className="text-sm text-muted-foreground">
              {isFile ? 'No file assignments yet.' : 'No quizzes yet.'}
            </p>
          )}
        </CardContent>
      </Card>

      {isFile ? (
        <FileSubmissionsReview assignments={assignments} />
      ) : (
        <PaperReview assignments={assignments} />
      )}
    </div>
  );
}
