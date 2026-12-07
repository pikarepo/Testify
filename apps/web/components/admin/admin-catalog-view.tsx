"use client";

import {
  authService,
  catalogService,
  useAdminUsers,
  useAllChapters,
  useAssignments,
  useBlockedUsers,
  useCatalogMutation,
  useCatalogQuestions,
  useChapterContent,
  useChapters,
  useClasses,
  useMidterms,
  useSemesters,
  useSubjects,
  useSubjectTree,
  useTopics,
  useUpdateUser,
} from "app-frontend";
import { useQueryClient } from "@tanstack/react-query";
import type {
  CatalogChapter,
  CatalogQuestion,
  CatalogTopic,
  ClassRoom,
  DifficultyLevelValue,
  DifficultyModeValue,
  Midterm,
  QuestionKindValue,
  QuestionTypeValue,
  QuizAssignment,
  Subject,
} from "app-shared";
import { QUESTION_TYPES } from "app-shared";
import { FileText, Check, FolderOpen, Image as ImageIcon, Link2, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useToast } from "@/components/toast-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DIFFICULTIES,
  DIFFICULTY_MODES,
  DIRECT_STYLE,
  fieldInput,
  InlineEditor,
  inputClass,
  normalizeQuestionType,
  normalizeStyleKey,
  QUESTION_KINDS,
  questionKindLabel,
  questionTypeLabel,
  resolveQuestionScope,
  Row,
  STYLE_OPTIONS,
  useAdminAction,
} from "./admin-shared";
import { ContentPanel } from "./content-panel";
import { EnrollmentPanel } from "./enrollment-panel";
import { MidtermsPanel } from "./midterms-panel";
import { QuestionPanel } from "./question-panel";
import { SetupPanel } from "./setup-panel";
import { SubjectPanel } from "./subject-panel";

// ── Semesters, classes and subject assignment ────────────────────────────────


// ── Class enrollment ─────────────────────────────────────────────────────────

// ── Subjects, chapters, topics and weights ───────────────────────────────────


// ── Chapter content (PDF / image) ────────────────────────────────────────────


// ── Question manager ─────────────────────────────────────────────────────────


// ── Quiz assignments ─────────────────────────────────────────────────────────

interface AssignmentValues {
  title: string;
  description: string;
  classId: string;
  midtermId: string;
  studentId: string;
  subjectId: string;
  chapterId: string;
  questionCount: string;
  dueAt: string;
  isActive: string;
  topicIds: string[];
  questionKinds: QuestionKindValue[];
  types: QuestionTypeValue[];
  difficultyMode: DifficultyModeValue;
}

function emptyAssignment(): AssignmentValues {
  return {
    title: "",
    description: "",
    classId: "",
    midtermId: "",
    studentId: "",
    subjectId: "",
    chapterId: "",
    questionCount: "30",
    dueAt: "",
    isActive: "true",
    topicIds: [],
    questionKinds: [],
    types: [],
    difficultyMode: "mixed",
  };
}

function assignmentValues(assignment: QuizAssignment): AssignmentValues {
  return {
    title: assignment.title,
    description: assignment.description,
    classId: assignment.classId,
    midtermId: assignment.midtermId ?? "",
    studentId: assignment.studentId ?? "",
    subjectId: assignment.subjectId,
    chapterId: assignment.chapterId ?? "",
    questionCount: String(assignment.questionCount),
    dueAt: assignment.dueAt
      ? new Date(new Date(assignment.dueAt).getTime() - new Date(assignment.dueAt).getTimezoneOffset() * 60_000)
          .toISOString()
          .slice(0, 16)
      : "",
    isActive: String(assignment.isActive),
    topicIds: [...assignment.topicIds],
    questionKinds: [...(assignment.questionKinds ?? [])],
    types: [...(assignment.types ?? [])].map(normalizeQuestionType),
    difficultyMode: assignment.difficultyMode ?? "mixed",
  };
}

function assignmentPayload(values: AssignmentValues): Record<string, unknown> {
  return {
    title: values.title,
    description: values.description,
    classId: values.classId,
    midtermId: values.midtermId || null,
    studentId: values.studentId || null,
    subjectId: values.subjectId,
    chapterId: values.chapterId || null,
    topicIds: values.topicIds,
    questionKinds: values.questionKinds,
    types: values.types.map(normalizeQuestionType),
    difficultyMode: values.difficultyMode,
    questionCount: Number(values.questionCount),
    dueAt: values.dueAt ? new Date(values.dueAt).toISOString() : null,
    isActive: values.isActive === "true",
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
      return "Choose a subject that belongs to the selected midterm.";
    }
    if (values.chapterId && midterm.chapterIds.length && !midterm.chapterIds.includes(values.chapterId)) {
      return "Choose a chapter that belongs to the selected midterm.";
    }
  }
  if (values.chapterId) {
    const chapter = chapters.find((item) => item.id === values.chapterId);
    if (chapter && chapter.subjectId !== values.subjectId) {
      return "Choose a chapter that belongs to the selected subject.";
    }
  }
  for (const topicId of values.topicIds) {
    const topic = topics.find((item) => item.id === topicId);
    if (!topic) return "A selected topic is no longer available.";
    if (values.chapterId && topic.chapterId !== values.chapterId) {
      return "Every selected topic must belong to the selected chapter.";
    }
    if (!values.chapterId) {
      const owner = chapters.find((item) => item.id === topic.chapterId);
      if (owner && owner.subjectId !== values.subjectId) {
        return "Every selected topic must belong to the selected subject.";
      }
    }
  }
  return null;
}

function AssignmentFields({
  value,
  onChange,
}: {
  value: AssignmentValues;
  onChange: (next: AssignmentValues) => void;
}) {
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
    (user) => user.role === "student" && user.classId === value.classId,
  );

  return (
    <div className="grid w-full gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label className="flex flex-col gap-1 text-sm text-muted-foreground">
        <span>Quiz title</span>
        <input
          className={fieldInput}
          value={value.title}
          placeholder="Quiz title"
          onChange={(event) => onChange({ ...value, title: event.target.value })}
          required
        />
      </label>
      <label className="flex flex-col gap-1 text-sm text-muted-foreground">
        <span>Class</span>
        <select
          className={fieldInput}
          value={value.classId}
          onChange={(event) => onChange({ ...value, classId: event.target.value, studentId: "" })}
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
              subjectId: "",
              chapterId: "",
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
            onChange({ ...value, subjectId: event.target.value, chapterId: "", topicIds: [] })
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
      <label className="flex flex-col gap-1 text-sm text-muted-foreground">
        <span>Chapter</span>
        <select
          className={fieldInput}
          value={value.chapterId}
          onChange={(event) => onChange({ ...value, chapterId: event.target.value, topicIds: [] })}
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
          max="100"
          value={value.questionCount}
          onChange={(event) => onChange({ ...value, questionCount: event.target.value })}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm text-muted-foreground">
        <span>Due date</span>
        <input
          className={fieldInput}
          type="datetime-local"
          value={value.dueAt}
          onChange={(event) => onChange({ ...value, dueAt: event.target.value })}
        />
      </label>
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
      <label className="flex flex-col gap-1 text-sm text-muted-foreground sm:col-span-2 lg:col-span-4">
        <span>Description</span>
        <input
          className={fieldInput}
          value={value.description}
          placeholder="Description"
          onChange={(event) => onChange({ ...value, description: event.target.value })}
        />
      </label>
      <div className="space-y-2 sm:col-span-2">
        <p className="text-sm text-muted-foreground">Question kinds (none selected = all kinds)</p>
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
                  checked ? "border-primary bg-primary-soft text-primary" : "border-border"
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
        <p className="text-sm text-muted-foreground">Question styles (none selected = all styles)</p>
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
                  checked ? "border-primary bg-primary-soft text-primary" : "border-border"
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
              {value.subjectId ? "No topics in this scope." : "Choose a subject to see topics."}
            </span>
          ) : (
            topics.map((topic) => {
              const checked = value.topicIds.includes(topic.id);
              return (
                <label
                  key={topic.id}
                  className={`flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2.5 text-sm ${
                    checked ? "border-primary bg-primary-soft text-primary" : "border-border"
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
    </div>
  );
}

function AssignmentRow({ assignment }: { assignment: QuizAssignment }) {
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState(() => assignmentValues(assignment));
  const action = useAdminAction();
  const { data: midterms = [] } = useMidterms();
  const { data: chapters = [] } = useChapters(values.subjectId || undefined);
  const { data: topics = [] } = useTopics({
    subjectId: values.subjectId || undefined,
    chapterId: values.chapterId || undefined,
  });
  const update = useCatalogMutation((input: { id: string; patch: Record<string, unknown> }) =>
    catalogService.updateAssignment(input.id, input.patch),
  );
  const remove = useCatalogMutation(catalogService.deleteAssignment);

  if (editing) {
    return (
      <div className="space-y-2 rounded-lg border border-primary/30 bg-primary-soft/30 p-3">
        <AssignmentFields value={values} onChange={setValues} />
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
                { id: assignment.id, patch: assignmentPayload(values) },
                {
                  onError: action.fail,
                  onSuccess: () => {
                    setEditing(false);
                    action.done("Assignment updated.");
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
          {assignment.className ?? "Class"} · {assignment.midtermName ?? "No midterm"} ·{" "}
          {assignment.subjectName ?? "Subject"} ·{" "}
          {assignment.studentName ? `${assignment.studentName} only` : "whole class"} ·{" "}
          {assignment.questionCount} questions
          {assignment.chapterId ? " · chapter scoped" : ""}
          {assignment.topicIds.length ? ` · ${assignment.topicIds.length} topics` : ""}
        </p>
        <p className="text-sm text-muted-foreground">
          Kinds:{" "}
          {assignment.questionKinds?.length
            ? assignment.questionKinds.map(questionKindLabel).join(", ")
            : "all"}
          {" · "}Difficulty mode: {assignment.difficultyMode ?? "mixed"}
        </p>
        <p className="text-sm text-muted-foreground">
          Styles:{" "}
          {assignment.types?.length
            ? assignment.types.map(questionTypeLabel).join(", ")
            : "all"}
        </p>
        {assignment.dueAt && (
          <p className="text-sm text-muted-foreground">
            Due {new Date(assignment.dueAt).toLocaleString()}
          </p>
        )}
      </div>
      <div className="flex items-center gap-2">
        <Badge variant={assignment.isActive ? "success" : "muted"}>
          {assignment.isActive ? "Active" : "Inactive"}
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
    </Row>
  );
}

function AssignmentsPanel() {
  const { data: assignments = [] } = useAssignments();
  const [values, setValues] = useState<AssignmentValues>(emptyAssignment);
  const action = useAdminAction();
  const create = useCatalogMutation(catalogService.createAssignment);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Create a quiz assignment</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              create.mutate(assignmentPayload(values), {
                onError: action.fail,
                onSuccess: () => {
                  action.done("Quiz assigned.");
                  setValues(emptyAssignment());
                },
              });
            }}
          >
            <AssignmentFields value={values} onChange={setValues} />
            <Button
              type="submit"
              disabled={create.isPending || !values.title || !values.classId || !values.subjectId}
            >
              <Plus /> Assign quiz
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Assigned quizzes</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {assignments.map((assignment) => (
            <AssignmentRow
              key={`${assignment.id}:${assignment.updatedAt}`}
              assignment={assignment}
            />
          ))}
          {assignments.length === 0 && (
            <p className="text-sm text-muted-foreground">No quizzes assigned yet.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ── Users: edit profiles, roles, classrooms and access ───────────────────────

function UsersPanel() {
  const queryClient = useQueryClient();
  const { data: users = [] } = useAdminUsers();
  const { data: blocked = [] } = useBlockedUsers();
  const { data: classes = [] } = useClasses();
  const { data: semesters = [] } = useSemesters();
  const [editing, setEditing] = useState<string | null>(null);
  const action = useAdminAction();

  const updateUser = useUpdateUser();
  const setBlocked = useCatalogMutation((input: { userId: string; blocked: boolean }) =>
    catalogService.setBlocked(input.userId, input.blocked),
  );
  const classNames = new Map(classes.map((item) => [item.id, item.name]));

  return (
    <Card>
      <CardHeader>
        <CardTitle>User management</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {users.map((user) => {
          const isBlocked = blocked.includes(user.id);
          if (editing === user.id) {
            return (
              <div key={user.id} className="space-y-2 rounded-lg border border-primary/30 bg-primary-soft/30 p-3">
                <p className="text-sm text-muted-foreground">{user.email}</p>
                <InlineEditor
                  fields={[
                    { name: "fullName", label: "Full name" },
                    {
                      name: "role",
                      label: "Role",
                      options: [
                        { value: "student", label: "Student" },
                        { value: "admin", label: "Admin" },
                      ],
                    },
                    {
                      name: "semesterId",
                      label: "Semester",
                      options: [
                        { value: "", label: "No semester" },
                        ...semesters.map((item) => ({ value: item.id, label: item.name })),
                      ],
                    },
                    {
                      name: "classId",
                      label: "Class",
                      options: [
                        { value: "", label: "No class" },
                        ...classes.map((item) => ({ value: item.id, label: item.name })),
                      ],
                    },
                  ]}
                  initial={{
                    fullName: user.fullName,
                    role: user.role,
                    semesterId: user.semesterId ?? "",
                    classId: user.classId ?? "",
                  }}
                  onSave={(values) =>
                    updateUser.mutate(
                      {
                        id: user.id,
                        patch: {
                          fullName: values.fullName,
                          role: values.role as "student" | "admin",
                          semesterId: values.semesterId || null,
                          classId: values.classId || null,
                        },
                      },
                      {
                        onError: (error) => action.fail(error),
                        onSuccess: () => {
                          setEditing(null);
                          action.done("User updated.");
                        },
                      },
                    )
                  }
                  onCancel={() => setEditing(null)}
                />
              </div>
            );
          }
          return (
            <Row key={user.id}>
              <div>
                <p className="text-sm font-medium">{user.fullName}</p>
                <p className="text-sm text-muted-foreground">
                  {user.email} · {user.role}
                  {user.classId ? ` · ${classNames.get(user.classId) ?? "class"}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant={isBlocked ? "outline" : "destructive"}
                  onClick={() =>
                    setBlocked.mutate(
                      { userId: user.id, blocked: !isBlocked },
                      {
                        onError: action.fail,
                        onSuccess: () =>
                          action.done(isBlocked ? "User unblocked." : "User blocked."),
                      },
                    )
                  }
                >
                  {isBlocked ? "Unblock" : "Block"}
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={async () => {
                    if (!window.confirm(`Delete user ${user.fullName || user.email}? This removes their account and cannot be undone.`)) return;
                    try {
                      await authService.deleteUser(user.id);
                      action.done("User deleted.");
                      await queryClient.invalidateQueries({ queryKey: ["auth", "users"] });
                    } catch (error) {
                      action.fail(error);
                    }
                  }}
                >
                  <Trash2 /> Delete
                </Button>
                <Button size="icon" variant="ghost" onClick={() => setEditing(user.id)}>
                  <Pencil className="size-4" />
                </Button>
              </div>
            </Row>
          );
        })}
        {users.length === 0 && <p className="text-sm text-muted-foreground">No users found.</p>}
      </CardContent>
    </Card>
  );
}

// Sample body of the bulk-import editor. Subject and midterm are not part of
// it: they are filled from the filters above by buildImportTemplate(), so
// loading the template can never invent an unrelated subject.
const IMPORT_TEMPLATE = {
  subject: {
    slug: "",
    name: "",
    description: "",
  },
  chapters: [
    {
      title: "Chapter 1",
      description: "",
      position: 0,
      weightPercent: 100,
      topics: [
        {
          title: "Topic 1",
          description: "",
          position: 0,
          weightPercent: 100,
          questions: [
            {
              prompt: "What is the unit of electric current?",
              concept: "Current",
              difficulty: "easy",
              type: "conceptual",
              questionKind: "mcq",
              options: ["Volt", "Ampere", "Ohm", "Watt"],
              correctOption: 1,
              position: 0,
            },
            {
              prompt: "State the SI unit of electric current in one word.",
              concept: "Current",
              difficulty: "moderate",
              type: "application",
              questionKind: "short_answer",
              expectedAnswer: "Ampere",
              answerHint: "It is named after the French physicist André-Marie Ampère.",
              position: 1,
            },
          ],
        },
      ],
    },
  ],
};

/**
 * Builds the template for the scope currently selected in the filters.
 *
 * The editor used to load a hardcoded "Applied Physics" payload whatever the
 * filters said, so importing into a chosen subject still carried that stray
 * subject (and a stray "Midterm 1"). The subject now comes from the selection;
 * with nothing selected the placeholders are empty so the API rejects the
 * import instead of creating a subject nobody asked for.
 */
function buildImportTemplate(
  subject?: { slug: string; name: string; description?: string },
  midterm?: { code: string; name: string },
) {
  return {
    ...IMPORT_TEMPLATE,
    subject: subject
      ? { slug: subject.slug, name: subject.name, description: subject.description ?? "" }
      : IMPORT_TEMPLATE.subject,
    ...(midterm
      ? { midterm: { code: midterm.code, name: midterm.name, position: 0, isActive: true } }
      : {}),
  };
}

function ImportPanel() {
  const { data: semesters = [] } = useSemesters();
  const [semesterId, setSemesterId] = useState("");
  const { data: classes = [] } = useClasses(semesterId || undefined);
  const [classId, setClassId] = useState("");
  const { data: subjects = [] } = useSubjects(classId || undefined);
  const [subjectId, setSubjectId] = useState("");
  const { data: midterms = [] } = useMidterms({ semesterId: semesterId || undefined, classId: classId || undefined });
  const [midtermId, setMidtermId] = useState("");
  const [jsonText, setJsonText] = useState(() => JSON.stringify(buildImportTemplate(), null, 2));
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const selectedSubject = subjects.find((subject) => subject.id === subjectId);
  const selectedMidterm = midterms.find((midterm) => midterm.id === midtermId);
  const loadTemplate = () =>
    setJsonText(JSON.stringify(buildImportTemplate(selectedSubject, selectedMidterm), null, 2));
  const action = useAdminAction();
  const importCatalog = useCatalogMutation((payload: Record<string, unknown>) => catalogService.importCatalog(payload));

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Bulk catalog import (transactional)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Select existing scope IDs (optional) and paste JSON. The API runs the import in one DB transaction via
            <code className="mx-1 rounded bg-muted px-1 py-0.5">import_catalog_bulk</code>. If any row fails, nothing is committed.
            Re-importing the same chapter/topic titles reuses them and adds new questions (incremental).
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <select className={inputClass} value={semesterId} onChange={(e) => { setSemesterId(e.target.value); setClassId(""); setSubjectId(""); setMidtermId(""); }}>
              <option value="">Semester (optional)</option>
              {semesters.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select className={inputClass} value={classId} onChange={(e) => { setClassId(e.target.value); setSubjectId(""); setMidtermId(""); }} disabled={!semesterId}>
              <option value="">Class (optional)</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select className={inputClass} value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
              <option value="">Subject (optional)</option>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select className={inputClass} value={midtermId} onChange={(e) => setMidtermId(e.target.value)} disabled={!semesterId}>
              <option value="">Midterm (optional)</option>
              {midterms.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={loadTemplate}>Load template</Button>
            <Button size="sm" variant="outline" onClick={() => {
              const blob = new Blob([jsonText], { type: "application/json" });
              const a = document.createElement("a");
              a.href = URL.createObjectURL(blob);
              a.download = "catalog-import.json";
              a.click();
              URL.revokeObjectURL(a.href);
            }}>Download JSON</Button>
          </div>
          <p className="text-sm text-muted-foreground">
            Loading the template fills <code>subject</code> (and <code>midterm</code>) from the filters above.
            With no subject selected those fields stay empty and the import is rejected, instead of silently
            creating a subject.
          </p>
          <textarea className={`${inputClass} min-h-[min(320px,45vh)] font-mono text-sm`} value={jsonText} onChange={(e) => setJsonText(e.target.value)} spellCheck={false} />
          <p className="text-sm text-muted-foreground">
            The template includes one MCQ (<code>questionKind: "mcq"</code> with four{" "}
            <code>options</code> and a <code>correctOption</code> index) and one short-answer example
            (<code>questionKind: "short_answer"</code> with <code>expectedAnswer</code> and{" "}
            <code>answerHint</code>).
          </p>
          <div className="flex gap-2">
            <Button disabled={importCatalog.isPending} onClick={() => {
              try {
                const parsed = JSON.parse(jsonText) as Record<string, unknown>;
                if (semesterId) parsed.semesterId = semesterId;
                if (classId) parsed.classId = classId;
                // The selected scope wins; drop any subject/midterm still in the
                // pasted JSON so it cannot create a second, unrelated subject.
                if (subjectId) {
                  parsed.subjectId = subjectId;
                  delete parsed.subject;
                }
                if (midtermId) {
                  parsed.midtermId = midtermId;
                  delete parsed.midterm;
                }
                setResult(null);
                importCatalog.mutate(parsed, {
                  onError: action.fail,
                  onSuccess: (res) => { setResult(res); action.done("Catalog imported."); },
                });
              } catch (e) {
                action.fail(e instanceof Error ? e.message : "Invalid JSON");
              }
            }}>
              <Plus /> {importCatalog.isPending ? "Importing..." : "Import JSON"}
            </Button>
          </div>
          {result && (
            <pre className="overflow-auto rounded-lg bg-muted p-3 text-xs sm:text-sm">{JSON.stringify(result, null, 2)}</pre>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Template notes</CardTitle></CardHeader>
        <CardContent className="text-sm text-muted-foreground space-y-2">
          <p><strong>Endpoint:</strong> <code>POST /api/catalog/import</code> (admin, JSON body).</p>
          <p><strong>Required:</strong> <code>subjectId</code> or <code>subject.slug+name</code>, and <code>chapters[]</code>.</p>
          <p><strong>Question kinds:</strong> every question sets <code>questionKind</code>. <code>mcq</code> needs exactly four <code>options</code> plus <code>correctOption</code> (0-3); <code>short_answer</code> and <code>long_answer</code> need a non-empty <code>expectedAnswer</code> and may include <code>answerHint</code>. The template above has one MCQ and one short-answer example using these fields.</p>
          <p><strong>Incremental:</strong> existing chapter/topic titles (same subject/chapter, case-insensitive) are reused; questions are inserted as new rows. Run again with 500 more questions in the same topic/chapter.</p>
          <p><strong>Midterm:</strong> pass <code>midtermId</code> or <code>midterm.code+name</code>; imported chapters/subject are linked through <code>public.midterms</code>, <code>midterm_subjects</code> and <code>midterm_chapters</code>.</p>
          <p><strong>Transaction:</strong> DB function <code>import_catalog_bulk</code> runs in a single PostgreSQL function transaction; validation/constraint errors roll back everything.</p>
        </CardContent>
      </Card>
    </div>
  );
}

export function AdminCatalogView() {
  const [tab, setTab] = useState<
    "setup" | "midterms" | "subjects" | "content" | "questions" | "import" | "assignments" | "users"
  >("setup");
  const tabs = [
    { id: "setup", label: "Classes & Enrollment" },
    { id: "midterms", label: "Midterms" },
    { id: "subjects", label: "Subjects & Chapters" },
    { id: "content", label: "Content" },
    { id: "questions", label: "Questions" },
    { id: "import", label: "Bulk Import" },
    { id: "assignments", label: "Assignments" },
    { id: "users", label: "Users" },
  ] as const;

  return (
    <div className="space-y-4">
      <nav className="flex flex-nowrap gap-2 overflow-x-auto border-b border-border pb-3">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`min-h-11 shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              tab === item.id ? "bg-primary-soft text-primary" : "text-muted-foreground hover:bg-muted"
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {tab === "setup" && (
        <div className="space-y-4">
          <SetupPanel />
          <EnrollmentPanel />
        </div>
      )}
      {tab === "midterms" && <MidtermsPanel />}
      {tab === "subjects" && <SubjectPanel />}
      {tab === "content" && <ContentPanel />}
      {tab === "questions" && <QuestionPanel />}
      {tab === "import" && <ImportPanel />}
      {tab === "assignments" && <AssignmentsPanel />}
      {tab === "users" && <UsersPanel />}
    </div>
  );
}
