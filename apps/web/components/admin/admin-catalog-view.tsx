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

const inputClass =
  "w-full min-h-11 rounded-xl border border-input bg-surface px-3 py-2.5 text-sm shadow-2xs transition-[color,background-color,border-color,box-shadow] duration-200 ease-out outline-none focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-ring/20";
const fieldInput =
  "w-full min-h-11 rounded-xl border border-input bg-surface px-3 py-2.5 text-sm shadow-2xs transition-[color,background-color,border-color,box-shadow] duration-200 ease-out outline-none focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-ring/20";

const QUESTION_KINDS: ReadonlyArray<{ value: QuestionKindValue; label: string }> = [
  { value: "mcq", label: "MCQs" },
  { value: "short_answer", label: "Short Q/A" },
  { value: "long_answer", label: "Long Q/A" },
];
const DIFFICULTIES: ReadonlyArray<{ value: DifficultyLevelValue; label: string }> = [
  { value: "easy", label: "Easy" },
  { value: "moderate", label: "Moderate" },
  { value: "difficult", label: "Difficult" },
];
const DIFFICULTY_MODES: ReadonlyArray<{ value: DifficultyModeValue; label: string }> = [
  { value: "mixed", label: "Mixed" },
  ...DIFFICULTIES,
];
const DIRECT_STYLE = "direct" as QuestionTypeValue;
const STYLE_ALIASES: Readonly<Record<string, string>> = { diect: "direct" };
const NON_STYLE_VALUES = new Set(["mcq", "mcqs"]);

function normalizeStyleKey(value: string | null | undefined): string {
  const key = value?.trim().toLowerCase() ?? "";
  return STYLE_ALIASES[key] ?? key;
}

function normalizeQuestionType(value: string | null | undefined): QuestionTypeValue {
  return normalizeStyleKey(value) as QuestionTypeValue;
}

// Derived from the canonical list so a backend `direct` addition appears
// everywhere automatically. The explicit direct entry keeps legacy data and
// new MCQs usable before that schema change lands. `mcq` is an answer format,
// never a style.
const STYLE_KEYS = Array.from(
  new Set(
    [...QUESTION_TYPES, DIRECT_STYLE]
      .map((value) => normalizeStyleKey(String(value)))
      .filter((value) => !NON_STYLE_VALUES.has(value)),
  ),
) as QuestionTypeValue[];
const STYLE_OPTIONS: ReadonlyArray<{ value: QuestionTypeValue; label: string }> = STYLE_KEYS.map(
  (value) => ({ value, label: value.charAt(0).toUpperCase() + value.slice(1) }),
);

function questionKindLabel(value: string | null | undefined): string {
  return QUESTION_KINDS.find((kind) => kind.value === value)?.label ?? "MCQs";
}

function questionTypeLabel(value: string | null | undefined): string {
  const normalized = normalizeStyleKey(value);
  const known = STYLE_OPTIONS.find((option) => option.value === normalized)?.label;
  if (known) return known;
  return normalized ? normalized.charAt(0).toUpperCase() + normalized.slice(1) : "";
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "That action failed. Please try again.";
}

function Row({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
      {children}
    </div>
  );
}

function useAdminAction() {
  const { show } = useToast();
  return {
    fail: (error: unknown) => show(errorMessage(error), "error"),
    done: (message: string) => show(message, "success"),
  };
}

/** Validate the chapter/topic pair locally before posting a question. */
function resolveQuestionScope(
  subjectId: string,
  chapterId: string,
  topicId: string,
  chapters: CatalogChapter[],
  topics: CatalogTopic[],
  action: ReturnType<typeof useAdminAction>,
): string | null {
  const topic = topics.find((item) => item.id === topicId);
  if (!subjectId || !topic) {
    action.fail(new Error("Select a subject and topic first."));
    return null;
  }
  const resolvedChapterId = chapterId || topic.chapterId;
  const chapter = chapters.find((item) => item.id === resolvedChapterId);
  if (!chapter || chapter.subjectId !== subjectId) {
    action.fail(new Error("Choose a chapter that belongs to the selected subject."));
    return null;
  }
  if (topic.chapterId !== resolvedChapterId) {
    action.fail(new Error("The selected topic does not belong to that chapter."));
    return null;
  }
  return resolvedChapterId;
}

interface EditorField {
  name: string;
  label?: string;
  type?: string;
  placeholder?: string;
  options?: Array<{ value: string; label: string }>;
}

function InlineEditor({
  fields,
  initial,
  onSave,
  onCancel,
}: {
  fields: EditorField[];
  initial: Record<string, string>;
  onSave: (values: Record<string, string>) => void;
  onCancel: () => void;
}) {
  return (
    <form
      className="grid w-full gap-3 rounded-lg border border-primary/30 bg-primary-soft/40 p-3 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const values: Record<string, string> = {};
        for (const field of fields) values[field.name] = String(form.get(field.name) ?? "");
        onSave(values);
      }}
    >
      {fields.map((field) => (
        <label key={field.name} className="flex flex-col gap-1 text-sm text-muted-foreground">
          <span>{field.label ?? field.name}</span>
          {field.options ? (
            <select
              name={field.name}
              defaultValue={initial[field.name] ?? ""}
              className={fieldInput}
            >
              {field.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          ) : (
            <input
              name={field.name}
              type={field.type ?? "text"}
              defaultValue={initial[field.name] ?? ""}
              placeholder={field.placeholder ?? field.label ?? field.name}
              className={fieldInput}
            />
          )}
        </label>
      ))}
      <div className="flex items-center gap-2 sm:col-span-2">
        <Button size="sm" type="submit">
          <Save /> Save
        </Button>
        <Button size="sm" variant="ghost" type="button" onClick={onCancel}>
          <X /> Cancel
        </Button>
      </div>
    </form>
  );
}

// ── Midterm exam periods ─────────────────────────────────────────────────────

interface MidtermValues {
  semesterId: string;
  code: string;
  name: string;
  position: string;
  isActive: string;
  subjectIds: string[];
  chapterIds: string[];
}

function midtermValues(midterm?: Midterm): MidtermValues {
  return {
    semesterId: midterm?.semesterId ?? "",
    code: midterm?.code ?? "",
    name: midterm?.name ?? "",
    position: String(midterm?.position ?? 0),
    isActive: String(midterm?.isActive ?? false),
    subjectIds: [...(midterm?.subjectIds ?? [])],
    chapterIds: [...(midterm?.chapterIds ?? [])],
  };
}

function MidtermForm({
  initial,
  semesters,
  subjects,
  chapters,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: MidtermValues;
  semesters: Array<{ id: string; name: string }>;
  subjects: Array<{ id: string; name: string }>;
  chapters: CatalogChapter[];
  submitLabel: string;
  onSubmit: (values: MidtermValues) => void;
  onCancel: () => void;
}) {
  const chaptersBySubject = new Map<string, CatalogChapter[]>();
  for (const chapter of chapters) {
    const list = chaptersBySubject.get(chapter.subjectId) ?? [];
    list.push(chapter);
    chaptersBySubject.set(chapter.subjectId, list);
  }
  const [values, setValues] = useState<MidtermValues>(() => ({
    ...initial,
    subjectIds: [...initial.subjectIds],
    chapterIds: [...initial.chapterIds],
  }));
  // Remember each subject's chapter selection so toggling the subject off and
  // back on doesn't undo chapters the admin deselected by hand.
  const [preservedChapters, setPreservedChapters] = useState<Record<string, string[]>>(() => {
    const selected = new Set(initial.chapterIds);
    const selections: Record<string, string[]> = {};
    for (const subjectId of initial.subjectIds) {
      selections[subjectId] = (chaptersBySubject.get(subjectId) ?? [])
        .filter((chapter) => selected.has(chapter.id))
        .map((chapter) => chapter.id);
    }
    return selections;
  });

  function toggleSubject(subjectId: string) {
    const has = values.subjectIds.includes(subjectId);
    const owned = (chaptersBySubject.get(subjectId) ?? []).map((chapter) => chapter.id);
    const ownedSet = new Set(owned);
    const ownedSelected = values.chapterIds.filter((id) => ownedSet.has(id));
    if (has) {
      setPreservedChapters((current) => ({ ...current, [subjectId]: ownedSelected }));
    }
    // First-time selection still starts with every chapter; a return visit
    // restores only the chapters that were selected when the subject was turned off.
    const restore = has ? ownedSelected : (preservedChapters[subjectId] ?? owned);
    setValues((current) => ({
      ...current,
      subjectIds: has
        ? current.subjectIds.filter((id) => id !== subjectId)
        : [...current.subjectIds, subjectId],
      chapterIds: has
        ? current.chapterIds.filter((id) => !ownedSet.has(id))
        : [...new Set([...current.chapterIds, ...restore])],
    }));
  }

  function toggleChapter(chapterId: string) {
    const ownerId = chapters.find((chapter) => chapter.id === chapterId)?.subjectId;
    const selected = values.chapterIds.includes(chapterId);
    const nextSelected = selected
      ? values.chapterIds.filter((id) => id !== chapterId)
      : [...values.chapterIds, chapterId];
    if (ownerId) {
      const ownedIds = new Set((chaptersBySubject.get(ownerId) ?? []).map((chapter) => chapter.id));
      setPreservedChapters((current) => ({
        ...current,
        [ownerId]: nextSelected.filter((id) => ownedIds.has(id)),
      }));
    }
    setValues((current) => ({
      ...current,
      chapterIds: current.chapterIds.includes(chapterId)
        ? current.chapterIds.filter((id) => id !== chapterId)
        : [...current.chapterIds, chapterId],
    }));
  }

  return (
    <form
      className="space-y-3 rounded-lg border border-primary/30 bg-primary-soft/30 p-3"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(values);
      }}
    >
      <div className="grid gap-2 sm:grid-cols-4">
        <select
          className={fieldInput}
          value={values.semesterId}
          onChange={(event) => setValues({ ...values, semesterId: event.target.value })}
          required
          aria-label="Semester"
        >
          <option value="">Choose semester</option>
          {semesters.map((semester) => (
            <option key={semester.id} value={semester.id}>
              {semester.name}
            </option>
          ))}
        </select>
        <input
          className={fieldInput}
          value={values.code}
          placeholder="mid-1"
          onChange={(event) => setValues({ ...values, code: event.target.value })}
          required
          aria-label="Code"
        />
        <input
          className={fieldInput}
          value={values.name}
          placeholder="Mid 1"
          onChange={(event) => setValues({ ...values, name: event.target.value })}
          required
          aria-label="Name"
        />
        <input
          className={fieldInput}
          type="number"
          min={0}
          value={values.position}
          onChange={(event) => setValues({ ...values, position: event.target.value })}
          aria-label="Position"
        />
      </div>
      <label className="flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 py-2.5 text-sm">
        <input
          type="checkbox"
          className="size-4"
          checked={values.isActive === "true"}
          onChange={(event) =>
            setValues({ ...values, isActive: event.target.checked ? "true" : "false" })
          }
        />
        Current midterm
      </label>
      <p className="text-sm text-muted-foreground">
        Only one midterm per semester can be current. Saving this as current deactivates the
        others, and every student page follows it.
      </p>

      <div className="space-y-2">
        <p className="text-sm font-medium">Subjects in this midterm</p>
        <div className="flex flex-wrap gap-2">
          {subjects.length === 0 ? (
            <span className="text-sm text-muted-foreground">Add subjects first.</span>
          ) : (
            subjects.map((subject) => (
              <label
                key={subject.id}
                className="flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 py-2.5 text-sm"
              >
                <input
                  type="checkbox"
                  className="size-4"
                  checked={values.subjectIds.includes(subject.id)}
                  onChange={() => toggleSubject(subject.id)}
                />
                {subject.name}
              </label>
            ))
          )}
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">Chapters in this midterm</p>
        <div className="flex flex-wrap gap-2">
          {values.subjectIds.length === 0 ? (
            <span className="text-sm text-muted-foreground">Choose subjects to see chapters.</span>
          ) : (
            values.subjectIds.flatMap((subjectId) =>
              (chaptersBySubject.get(subjectId) ?? []).map((chapter) => (
                <label
                  key={chapter.id}
                  className="flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 py-2.5 text-sm"
                >
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={values.chapterIds.includes(chapter.id)}
                    onChange={() => toggleChapter(chapter.id)}
                  />
                  {chapter.title}
                </label>
              )),
            )
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Button size="sm" type="submit">
          <Save /> {submitLabel}
        </Button>
        <Button size="sm" variant="ghost" type="button" onClick={onCancel}>
          <X /> Cancel
        </Button>
      </div>
    </form>
  );
}

function MidtermsPanel() {
  const { data: midterms = [] } = useMidterms();
  const { data: semesters = [] } = useSemesters();
  const { data: subjects = [] } = useSubjects();
  const { data: chapters = [] } = useAllChapters();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const action = useAdminAction();

  const createMidterm = useCatalogMutation(catalogService.createMidterm);
  const updateMidterm = useCatalogMutation((input: { id: string; patch: Record<string, unknown> }) =>
    catalogService.updateMidterm(input.id, input.patch),
  );
  const deleteMidterm = useCatalogMutation(catalogService.deleteMidterm);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Midterms</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Each midterm owns its own subjects, chapters and quizzes. Only one midterm per semester
          is current, and every student page follows it. Assign quizzes to a midterm in the
          Assignments tab.
        </p>
        {creating ? (
          <MidtermForm
            initial={midtermValues()}
            semesters={semesters}
            subjects={subjects}
            chapters={chapters}
            submitLabel="Add midterm"
            onCancel={() => setCreating(false)}
            onSubmit={(values) =>
              createMidterm.mutate(
                {
                  semesterId: values.semesterId,
                  code: values.code,
                  name: values.name,
                  position: Number(values.position),
                  isActive: values.isActive === "true",
                  subjectIds: values.subjectIds,
                  chapterIds: values.chapterIds,
                },
                {
                  onError: action.fail,
                  onSuccess: () => {
                    setCreating(false);
                    action.done("Midterm created.");
                  },
                },
              )
            }
          />
        ) : (
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus /> Add midterm
          </Button>
        )}

        <div className="space-y-2">
          {midterms.map((midterm) =>
            editing === midterm.id ? (
              <MidtermForm
                key={midterm.id}
                initial={midtermValues(midterm)}
                semesters={semesters}
                subjects={subjects}
                chapters={chapters}
                submitLabel="Save midterm"
                onCancel={() => setEditing(null)}
                onSubmit={(values) =>
                  updateMidterm.mutate(
                    {
                      id: midterm.id,
                      patch: {
                        semesterId: values.semesterId,
                        code: values.code,
                        name: values.name,
                        position: Number(values.position),
                        isActive: values.isActive === "true",
                        subjectIds: values.subjectIds,
                        chapterIds: values.chapterIds,
                      },
                    },
                    {
                      onError: action.fail,
                      onSuccess: () => {
                        setEditing(null);
                        action.done("Midterm updated.");
                      },
                    },
                  )
                }
              />
            ) : (
              <Row key={midterm.id}>
                <div>
                  <p className="text-sm font-medium">{midterm.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {midterm.code} · {midterm.subjectIds.length} subjects ·{" "}
                    {midterm.chapterIds.length} chapters ·{" "}
                    {midterm.isActive ? "current" : "inactive"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button size="icon" variant="ghost" onClick={() => setEditing(midterm.id)}>
                    <Pencil className="size-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() =>
                      deleteMidterm.mutate(midterm.id, {
                        onError: action.fail,
                        onSuccess: () => action.done("Midterm deleted."),
                      })
                    }
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </Row>
            ),
          )}
          {midterms.length === 0 && (
            <p className="text-sm text-muted-foreground">No midterms yet. Add one above.</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

// ── Semesters, classes and subject assignment ────────────────────────────────

function ClassSubjectsRow({ classRoom, subjects }: { classRoom: ClassRoom; subjects: Subject[] }) {
  const { data: assigned = [] } = useSubjects(classRoom.id);
  const assignedIds = new Set(assigned.map((subject) => subject.id));
  const action = useAdminAction();
  const assign = useCatalogMutation((input: { subjectId: string; classId: string }) =>
    catalogService.assignSubject(input.subjectId, input.classId),
  );
  const unassign = useCatalogMutation((input: { subjectId: string; classId: string }) =>
    catalogService.unassignSubject(input.subjectId, input.classId),
  );

  return (
    <div className="space-y-2 rounded-lg border border-border px-3 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{classRoom.name}</span>
        <Badge variant="muted">{classRoom.code}</Badge>
        <span className="text-sm text-muted-foreground">
          {assigned.length} of {subjects.length} subjects
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {subjects.map((subject) => {
          const active = assignedIds.has(subject.id);
          const input = { subjectId: subject.id, classId: classRoom.id };
          return (
            <Button
              key={subject.id}
              className="min-h-11"
              size="sm"
              variant={active ? "default" : "outline"}
              disabled={assign.isPending || unassign.isPending}
              onClick={() => {
                if (active) {
                  unassign.mutate(input, {
                    onError: action.fail,
                    onSuccess: () =>
                      action.done(`Removed ${subject.name} from ${classRoom.name}.`),
                  });
                } else {
                  assign.mutate(input, {
                    onError: action.fail,
                    onSuccess: () => action.done(`Assigned ${subject.name} to ${classRoom.name}.`),
                  });
                }
              }}
            >
              {active ? <Check className="size-3.5" /> : <Plus className="size-3.5" />}
              {subject.name}
            </Button>
          );
        })}
        {subjects.length === 0 && (
          <p className="text-sm text-muted-foreground">Create a subject first.</p>
        )}
      </div>
    </div>
  );
}

function SetupPanel() {
  const { data: semesters = [] } = useSemesters();
  const { data: classes = [] } = useClasses();
  const { data: subjects = [] } = useSubjects();
  const [editing, setEditing] = useState<string | null>(null);
  const action = useAdminAction();

  const createSemester = useCatalogMutation(catalogService.createSemester);
  const updateSemester = useCatalogMutation((input: { id: string; patch: Record<string, unknown> }) =>
    catalogService.updateSemester(input.id, input.patch),
  );
  const deleteSemester = useCatalogMutation(catalogService.deleteSemester);
  const createClass = useCatalogMutation(catalogService.createClass);
  const updateClass = useCatalogMutation((input: { id: string; patch: Record<string, unknown> }) =>
    catalogService.updateClass(input.id, input.patch),
  );
  const deleteClass = useCatalogMutation(catalogService.deleteClass);
  const semesterOptions = [
    { value: "", label: "No semester" },
    ...semesters.map((semester) => ({ value: semester.id, label: semester.name })),
  ];
  const activeOptions = [
    { value: "true", label: "Active" },
    { value: "false", label: "Inactive" },
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Semesters &amp; classes</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              createSemester.mutate(
                {
                  code: String(form.get("code") ?? ""),
                  name: String(form.get("name") ?? ""),
                  startsOn: String(form.get("startsOn") ?? "") || undefined,
                  endsOn: String(form.get("endsOn") ?? "") || undefined,
                },
                {
                  onError: action.fail,
                  onSuccess: () => action.done("Semester created."),
                },
              );
              event.currentTarget.reset();
            }}
          >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input name="code" required placeholder="fall-2026" className={inputClass} />
              <input name="name" required placeholder="Fall 2026" className={inputClass} />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input name="startsOn" type="date" className={inputClass} />
              <input name="endsOn" type="date" className={inputClass} />
            </div>
            <Button size="sm" type="submit">
              <Plus /> Add semester
            </Button>
          </form>

          <div className="space-y-2">
            {semesters.map((semester) =>
              editing === semester.id ? (
                <InlineEditor
                  key={semester.id}
                  fields={[
                    { name: "code", label: "Code" },
                    { name: "name", label: "Name" },
                    { name: "startsOn", label: "Starts", type: "date" },
                    { name: "endsOn", label: "Ends", type: "date" },
                    { name: "isActive", label: "Status", options: activeOptions },
                  ]}
                  initial={{
                    code: semester.code,
                    name: semester.name,
                    startsOn: semester.startsOn ?? "",
                    endsOn: semester.endsOn ?? "",
                    isActive: String(semester.isActive),
                  }}
                  onSave={(values) => {
                    updateSemester.mutate(
                      {
                        id: semester.id,
                        patch: {
                          code: values.code,
                          name: values.name,
                          startsOn: values.startsOn || null,
                          endsOn: values.endsOn || null,
                          isActive: values.isActive === "true",
                        },
                      },
                      {
                        onError: action.fail,
                        onSuccess: () => {
                          setEditing(null);
                          action.done("Semester updated.");
                        },
                      },
                    );
                  }}
                  onCancel={() => setEditing(null)}
                />
              ) : (
                <Row key={semester.id}>
                  <span className="text-sm font-medium">{semester.name}</span>
                  <div className="flex items-center gap-2">
                    <Badge variant="muted">{semester.code}</Badge>
                    <Button size="icon" variant="ghost" onClick={() => setEditing(semester.id)}>
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => deleteSemester.mutate(semester.id, { onError: action.fail })}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </Row>
              ),
            )}
            {semesters.length === 0 && <p className="text-sm text-muted-foreground">No semesters yet.</p>}
          </div>

          <form
            className="space-y-2 border-t border-border pt-4"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const semesterId = String(form.get("semesterId") ?? "");
              if (!semesterId) {
                action.fail(new Error("Choose a semester first."));
                return;
              }
              createClass.mutate(
                {
                  code: String(form.get("code") ?? ""),
                  name: String(form.get("name") ?? ""),
                  semesterId,
                },
                {
                  onError: action.fail,
                  onSuccess: () => action.done("Class created."),
                },
              );
              event.currentTarget.reset();
            }}
          >
            <select name="semesterId" className={inputClass} required>
              <option value="">Select semester</option>
              {semesters.map((semester) => (
                <option key={semester.id} value={semester.id}>
                  {semester.name}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input name="code" required placeholder="bscs-1a" className={inputClass} />
              <input name="name" required placeholder="BSCS 1A" className={inputClass} />
            </div>
            <Button size="sm" type="submit">
              <Plus /> Add class
            </Button>
          </form>

          <div className="space-y-2">
            {classes.map((item) =>
              editing === item.id ? (
                <InlineEditor
                  key={item.id}
                  fields={[
                    { name: "code", label: "Code" },
                    { name: "name", label: "Name" },
                    { name: "semesterId", label: "Semester", options: semesterOptions.slice(1) },
                    { name: "isActive", label: "Status", options: activeOptions },
                  ]}
                  initial={{
                    code: item.code,
                    name: item.name,
                    semesterId: item.semesterId,
                    isActive: String(item.isActive),
                  }}
                  onSave={(values) => {
                    updateClass.mutate(
                      {
                        id: item.id,
                        patch: {
                          code: values.code,
                          name: values.name,
                          semesterId: values.semesterId,
                          isActive: values.isActive === "true",
                        },
                      },
                      {
                        onError: action.fail,
                        onSuccess: () => {
                          setEditing(null);
                          action.done("Class updated.");
                        },
                      },
                    );
                  }}
                  onCancel={() => setEditing(null)}
                />
              ) : (
                <Row key={item.id}>
                  <span className="text-sm">{item.name}</span>
                  <div className="flex items-center gap-2">
                    <Badge variant="muted">{item.code}</Badge>
                    <Button size="icon" variant="ghost" onClick={() => setEditing(item.id)}>
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => deleteClass.mutate(item.id, { onError: action.fail })}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </Row>
              ),
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Assign subjects to classes</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Click a subject to toggle it for a class. Students inherit their class&apos;s subjects.
          </p>
          <div className="space-y-2">
            {classes.map((classRoom) => (
              <ClassSubjectsRow key={classRoom.id} classRoom={classRoom} subjects={subjects} />
            ))}
            {classes.length === 0 && (
              <p className="text-sm text-muted-foreground">Create a class first.</p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// ── Class enrollment ─────────────────────────────────────────────────────────

function EnrollmentPanel() {
  const { data: users = [] } = useAdminUsers();
  const { data: classes = [] } = useClasses();
  const [classId, setClassId] = useState("");
  const [studentId, setStudentId] = useState("");
  const action = useAdminAction();
  const updateUser = useUpdateUser();

  const selectedClass = classes.find((item) => item.id === classId);
  const students = users.filter((user) => user.role === "student");
  const enrolled = students.filter((user) => user.classId === classId);
  const available = students.filter((user) => user.classId !== classId);
  const className = (id?: string | null) =>
    id ? (classes.find((item) => item.id === id)?.name ?? "another class") : "no class";

  const patchClassroom = (user: (typeof students)[number], nextClassId: string) => {
    updateUser.mutate(
      {
        id: user.id,
        patch: {
          classId: nextClassId || null,
          semesterId: nextClassId ? (selectedClass?.semesterId ?? null) : null,
        },
      },
      {
        onError: action.fail,
        onSuccess: () =>
          action.done(nextClassId ? `${user.fullName || user.email} enrolled.` : "Student removed from class."),
      },
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Enroll students in a class</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <select
          className={inputClass}
          value={classId}
          onChange={(event) => {
            setClassId(event.target.value);
            setStudentId("");
          }}
        >
          <option value="">Select class / section</option>
          {classes.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>

        {classId ? (
          <>
            <form
              className="flex flex-wrap gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                const student = students.find((item) => item.id === studentId);
                if (!student) {
                  action.fail(new Error("Choose a student first."));
                  return;
                }
                patchClassroom(student, classId);
                setStudentId("");
              }}
            >
              <select
                className={inputClass}
                value={studentId}
                onChange={(event) => setStudentId(event.target.value)}
                required
              >
                <option value="">Choose a student</option>
                {available.map((student) => (
                  <option key={student.id} value={student.id}>
                    {student.fullName || student.email} (currently in {className(student.classId)})
                  </option>
                ))}
              </select>
              <Button type="submit" disabled={!studentId}>
                <Plus /> Enroll student
              </Button>
            </form>

            <div className="space-y-2">
              <p className="text-sm font-medium text-muted-foreground">
                Enrolled students ({enrolled.length})
              </p>
              {enrolled.map((student) => (
                <Row key={student.id}>
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{student.fullName || student.email}</p>
                    <p className="text-sm text-muted-foreground">{student.email}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => patchClassroom(student, "")}
                  >
                    Remove from class
                  </Button>
                </Row>
              ))}
              {enrolled.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  No students enrolled in this class yet.
                </p>
              )}
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            Select a class to enroll or remove students. Students must belong to a class before
            they can start assigned quizzes.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

// ── Subjects, chapters, topics and weights ───────────────────────────────────

function SubjectPanel() {
  const { data: subjects = [] } = useSubjects();
  const { data: allChapters = [], isLoading: chaptersLoading } = useAllChapters();
  const [subjectId, setSubjectId] = useState("");
  const { data: chapters = [] } = useChapters(subjectId || undefined);
  const [chapterId, setChapterId] = useState("");
  const { data: topics = [] } = useTopics({
    chapterId: chapterId || undefined,
    subjectId: subjectId || undefined,
  });
  const [editing, setEditing] = useState<string | null>(null);
  const action = useAdminAction();

  // Open the first subject that actually has chapters (and its first chapter)
  // automatically, so the chapter and topic controls are visible immediately.
  useEffect(() => {
    if (subjectId || chaptersLoading || subjects.length === 0) return;
    const withChapters = subjects.find((subject) =>
      allChapters.some((chapter) => chapter.subjectId === subject.id),
    );
    setSubjectId((withChapters ?? subjects[0]!).id);
  }, [subjects, allChapters, chaptersLoading, subjectId]);
  useEffect(() => {
    if (!chapterId && chapters.length > 0) setChapterId(chapters[0]!.id);
  }, [chapters, chapterId]);

  const createSubject = useCatalogMutation(catalogService.createSubject);
  const updateSubject = useCatalogMutation((input: { id: string; patch: Record<string, unknown> }) =>
    catalogService.updateSubject(input.id, input.patch),
  );
  const deleteSubject = useCatalogMutation(catalogService.deleteSubject);
  const createChapter = useCatalogMutation(catalogService.createChapter);
  const updateChapter = useCatalogMutation((input: { id: string; patch: Record<string, unknown> }) =>
    catalogService.updateChapter(input.id, input.patch),
  );
  const deleteChapter = useCatalogMutation(catalogService.deleteChapter);
  const createTopic = useCatalogMutation(catalogService.createTopic);
  const updateTopic = useCatalogMutation((input: { id: string; patch: Record<string, unknown> }) =>
    catalogService.updateTopic(input.id, input.patch),
  );
  const deleteTopic = useCatalogMutation(catalogService.deleteTopic);
  const activeOptions = [
    { value: "true", label: "Active" },
    { value: "false", label: "Inactive" },
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Subjects</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            className="grid gap-2 sm:grid-cols-[1fr,1fr,2fr,auto]"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              createSubject.mutate(
                {
                  slug: String(form.get("slug") ?? ""),
                  name: String(form.get("name") ?? ""),
                  description: String(form.get("description") ?? ""),
                },
                { onError: action.fail, onSuccess: () => action.done("Subject created.") },
              );
              event.currentTarget.reset();
            }}
          >
            <input name="slug" required placeholder="mathematics" className={inputClass} />
            <input name="name" required placeholder="Mathematics" className={inputClass} />
            <input name="description" placeholder="Description" className={inputClass} />
            <Button type="submit">
              <Plus /> Add
            </Button>
          </form>
          <div className="space-y-2">
            {subjects.map((subject) =>
              editing === subject.id ? (
                <InlineEditor
                  key={subject.id}
                  fields={[
                    { name: "slug", label: "Slug" },
                    { name: "name", label: "Name" },
                    { name: "description", label: "Description" },
                    { name: "isActive", label: "Status", options: activeOptions },
                  ]}
                  initial={{
                    slug: subject.slug,
                    name: subject.name,
                    description: subject.description,
                    isActive: String(subject.isActive),
                  }}
                  onSave={(values) =>
                    updateSubject.mutate(
                      {
                        id: subject.id,
                        patch: {
                          slug: values.slug,
                          name: values.name,
                          description: values.description,
                          isActive: values.isActive === "true",
                        },
                      },
                      {
                        onError: action.fail,
                        onSuccess: () => {
                          setEditing(null);
                          action.done("Subject updated.");
                        },
                      },
                    )
                  }
                  onCancel={() => setEditing(null)}
                />
              ) : (
                <Row key={subject.id}>
                  <button
                    type="button"
                    className={`min-h-11 text-sm font-medium ${subjectId === subject.id ? "text-primary" : ""}`}
                    onClick={() => setSubjectId(subject.id)}
                  >
                    {subject.name}{" "}
                    <span className="text-sm text-muted-foreground">({subject.slug})</span>
                  </button>
                  <div className="flex items-center gap-2">
                    <Button size="icon" variant="ghost" onClick={() => setEditing(subject.id)}>
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => deleteSubject.mutate(subject.id, { onError: action.fail })}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </Row>
              ),
            )}
            {subjects.length === 0 && (
              <p className="text-sm text-muted-foreground">No subjects yet.</p>
            )}
          </div>
        </CardContent>
      </Card>

      {subjectId && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Chapters</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <form
                className="space-y-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = new FormData(event.currentTarget);
                  createChapter.mutate(
                    {
                      subjectId,
                      title: String(form.get("title") ?? ""),
                      description: String(form.get("description") ?? ""),
                      position: Number(form.get("position") ?? 0),
                      weightPercent: Number(form.get("weight") ?? 0),
                    },
                    { onError: action.fail, onSuccess: () => action.done("Chapter created.") },
                  );
                  event.currentTarget.reset();
                }}
              >
                <input name="title" required placeholder="Chapter title" className={inputClass} />
                <input name="description" placeholder="Description" className={inputClass} />
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    name="position"
                    type="number"
                    min="0"
                    defaultValue="0"
                    placeholder="Order"
                    className={inputClass}
                  />
                  <input
                    name="weight"
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    required
                    placeholder="Weight %"
                    className={inputClass}
                  />
                </div>
                <Button size="sm" type="submit">
                  <Plus /> Add chapter
                </Button>
              </form>
              <div className="space-y-2">
                {chapters.map((chapter) =>
                  editing === chapter.id ? (
                    <InlineEditor
                      key={chapter.id}
                      fields={[
                        { name: "title", label: "Title" },
                        { name: "description", label: "Description" },
                        { name: "position", label: "Order", type: "number" },
                        { name: "weightPercent", label: "Weight %", type: "number" },
                      ]}
                      initial={{
                        title: chapter.title,
                        description: chapter.description,
                        position: String(chapter.position),
                        weightPercent: String(chapter.weightPercent),
                      }}
                      onSave={(values) =>
                        updateChapter.mutate(
                          {
                            id: chapter.id,
                            patch: {
                              title: values.title,
                              description: values.description,
                              position: Number(values.position),
                              weightPercent: Number(values.weightPercent),
                            },
                          },
                          {
                            onError: action.fail,
                            onSuccess: () => {
                              setEditing(null);
                              action.done("Chapter updated.");
                            },
                          },
                        )
                      }
                      onCancel={() => setEditing(null)}
                    />
                  ) : (
                    <Row key={chapter.id}>
                      <button
                        type="button"
                        className={`min-h-11 text-sm ${chapterId === chapter.id ? "text-primary" : ""}`}
                        onClick={() => setChapterId(chapter.id)}
                      >
                        {chapter.title}
                      </button>
                      <div className="flex items-center gap-2">
                        <Badge variant="muted">{chapter.weightPercent}%</Badge>
                        <Link
                          href={`/admin/content?subject=${encodeURIComponent(subjectId)}&chapter=${encodeURIComponent(chapter.id)}`}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-primary hover:bg-primary-soft sm:min-h-9"
                        >
                          <FolderOpen className="size-4" /> Manage content
                        </Link>
                        <Button size="icon" variant="ghost" onClick={() => setEditing(chapter.id)}>
                          <Pencil className="size-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => deleteChapter.mutate(chapter.id, { onError: action.fail })}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </Row>
                  ),
                )}
              </div>
            </CardContent>
          </Card>

          {chapterId && (
            <Card>
              <CardHeader>
                <CardTitle>Topics in this chapter</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <form
                  className="space-y-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const form = new FormData(event.currentTarget);
                    createTopic.mutate(
                      {
                        chapterId,
                        title: String(form.get("title") ?? ""),
                        description: String(form.get("description") ?? ""),
                        position: Number(form.get("position") ?? 0),
                        weightPercent: Number(form.get("weight") ?? 0),
                      },
                      { onError: action.fail, onSuccess: () => action.done("Topic created.") },
                    );
                    event.currentTarget.reset();
                  }}
                >
                  <input name="title" required placeholder="Topic title" className={inputClass} />
                  <input name="description" placeholder="Description" className={inputClass} />
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      name="position"
                      type="number"
                      min="0"
                      defaultValue="0"
                      placeholder="Order"
                      className={inputClass}
                    />
                    <input
                      name="weight"
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      required
                      placeholder="Weight %"
                      className={inputClass}
                    />
                  </div>
                  <Button size="sm" type="submit">
                    <Plus /> Add topic
                  </Button>
                </form>
                <div className="space-y-2">
                  {topics.map((topic) =>
                    editing === topic.id ? (
                      <InlineEditor
                        key={topic.id}
                        fields={[
                          { name: "title", label: "Title" },
                          { name: "description", label: "Description" },
                          { name: "position", label: "Order", type: "number" },
                          { name: "weightPercent", label: "Weight %", type: "number" },
                        ]}
                        initial={{
                          title: topic.title,
                          description: topic.description,
                          position: String(topic.position),
                          weightPercent: String(topic.weightPercent),
                        }}
                        onSave={(values) =>
                          updateTopic.mutate(
                            {
                              id: topic.id,
                              patch: {
                                title: values.title,
                                description: values.description,
                                position: Number(values.position),
                                weightPercent: Number(values.weightPercent),
                              },
                            },
                            {
                              onError: action.fail,
                              onSuccess: () => {
                                setEditing(null);
                                action.done("Topic updated.");
                              },
                            },
                          )
                        }
                        onCancel={() => setEditing(null)}
                      />
                    ) : (
                      <Row key={topic.id}>
                        <span className="text-sm">{topic.title}</span>
                        <div className="flex items-center gap-2">
                          <Badge variant="muted">{topic.weightPercent}%</Badge>
                          <Button size="icon" variant="ghost" onClick={() => setEditing(topic.id)}>
                            <Pencil className="size-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => deleteTopic.mutate(topic.id, { onError: action.fail })}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      </Row>
                    ),
                  )}
                </div>
                <p className="text-sm text-muted-foreground">
                  Whole-subject quiz weight = chapter weight × topic weight. Chapter quizzes use
                  topic weight alone.
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

// ── Chapter content (PDF / image) ────────────────────────────────────────────

function ContentPanel() {
  const { data: subjects = [] } = useSubjects();
  const [subjectId, setSubjectId] = useState("");
  const { data: chapters = [] } = useChapters(subjectId || undefined);
  const [chapterId, setChapterId] = useState("");
  const { data: tree } = useSubjectTree(subjectId || undefined);
  const { data: contents = [] } = useChapterContent(chapterId || undefined);
  const action = useAdminAction();

  const uploadPdf = useCatalogMutation((input: { chapterId: string; title: string; file: File }) =>
    catalogService.uploadPdf(input.chapterId, input.title, input.file),
  );
  const uploadImage = useCatalogMutation((input: { chapterId: string; title: string; file: File }) =>
    catalogService.uploadImage(input.chapterId, input.title, input.file),
  );
  const addLink = useCatalogMutation(
    (input: { chapterId: string; title: string; kind: "link" | "note"; url?: string }) =>
      catalogService.createLinkContent(input.chapterId, input),
  );
  const removeContent = useCatalogMutation(catalogService.deleteContent);

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap gap-3 pt-6">
          <select
            className={inputClass}
            value={subjectId}
            onChange={(event) => {
              setSubjectId(event.target.value);
              setChapterId("");
            }}
          >
            <option value="">Select subject</option>
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name}
              </option>
            ))}
          </select>
          <select
            className={inputClass}
            value={chapterId}
            onChange={(event) => setChapterId(event.target.value)}
            disabled={!subjectId}
          >
            <option value="">Select chapter</option>
            {chapters.map((chapter) => (
              <option key={chapter.id} value={chapter.id}>
                {chapter.title}
              </option>
            ))}
          </select>
        </CardContent>
      </Card>

      {chapterId && (
        <Card>
          <CardHeader className="flex-row items-center justify-between gap-3">
            <CardTitle>Upload chapter content</CardTitle>
            <Link
              href={`/admin/content?subject=${encodeURIComponent(subjectId)}&chapter=${encodeURIComponent(chapterId)}`}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-primary hover:bg-primary-soft sm:min-h-9"
            >
              <FolderOpen className="size-4" /> Manage content
            </Link>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2 rounded-lg border border-border p-3">
                <p className="text-sm font-medium">PDF file</p>
                <input
                  type="file"
                  accept="application/pdf"
                  className="w-full min-h-11 px-3 py-2.5 text-sm"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    uploadPdf.mutate(
                      { chapterId, title: file.name, file },
                      { onError: action.fail, onSuccess: () => action.done("PDF uploaded.") },
                    );
                    event.target.value = "";
                  }}
                />
              </div>
              <div className="space-y-2 rounded-lg border border-border p-3">
                <p className="text-sm font-medium">Chapter image</p>
                <input
                  type="file"
                  accept="image/*"
                  className="w-full min-h-11 px-3 py-2.5 text-sm"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    uploadImage.mutate(
                      { chapterId, title: file.name, file },
                      { onError: action.fail, onSuccess: () => action.done("Image uploaded.") },
                    );
                    event.target.value = "";
                  }}
                />
              </div>
            </div>

            <form
              className="flex flex-wrap gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                addLink.mutate(
                  {
                    chapterId,
                    title: String(form.get("title") ?? ""),
                    kind: String(form.get("kind") ?? "link") as "link" | "note",
                    url: String(form.get("url") ?? "") || undefined,
                  },
                  { onError: action.fail, onSuccess: () => action.done("Content added.") },
                );
                event.currentTarget.reset();
              }}
            >
              <input name="title" required placeholder="Title" className={inputClass} />
              <select name="kind" className={inputClass}>
                <option value="link">Link</option>
                <option value="note">Note</option>
              </select>
              <input name="url" placeholder="https://..." className={inputClass} />
              <Button type="submit">
                <Link2 /> Add
              </Button>
            </form>

            <div className="space-y-2">
              {contents.map((content) => (
                <Row key={content.id}>
                  <div className="flex min-w-0 items-center gap-3 text-sm">
                    {content.kind === "image" ? (
                      content.url ? (
                        // Signed Supabase URLs can point to any project host.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={content.url}
                          alt={content.title}
                          className="size-10 rounded object-cover"
                        />
                      ) : (
                        <ImageIcon className="size-4" />
                      )
                    ) : content.kind === "pdf" ? (
                      <FileText className="size-4" />
                    ) : (
                      <Link2 className="size-4" />
                    )}
                    {content.url ? (
                      <a
                        href={content.url}
                        target="_blank"
                        rel="noreferrer"
                        className="truncate hover:underline"
                      >
                        {content.title}
                      </a>
                    ) : (
                      <span className="truncate">{content.title}</span>
                    )}
                    <Badge variant="muted">{content.kind}</Badge>
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => removeContent.mutate(content.id, { onError: action.fail })}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </Row>
              ))}
              {contents.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  No content uploaded for this chapter.
                </p>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              Files are stored in the private Supabase bucket. Links expire one hour after the page
              loads; reopen the tab to refresh them.
            </p>
          </CardContent>
        </Card>
      )}

      {tree && !chapterId && (
        <p className="text-sm text-muted-foreground">
          {tree.chapters.length} chapters in {tree.subject.name}. Select a chapter to manage its
          PDFs and images.
        </p>
      )}
    </div>
  );
}

// ── Question manager ─────────────────────────────────────────────────────────

interface QuestionEditorValues {
  prompt: string;
  questionKind: QuestionKindValue;
  expectedAnswer: string;
  answerHint: string;
  options: string[];
  correctOption: number;
  concept: string;
  difficulty: string;
  type: string;
  chapterId: string;
  topicId: string;
  position: number;
}

/** Stacked, labelled editor: touch-friendly and kind-aware (no 13-field inline wrap). */
function QuestionEditor({
  question,
  chapters,
  topics,
  onSave,
  onCancel,
}: {
  question: CatalogQuestion;
  chapters: CatalogChapter[];
  topics: CatalogTopic[];
  onSave: (values: QuestionEditorValues) => void;
  onCancel: () => void;
}) {
  const [kind, setKind] = useState<QuestionKindValue>(question.questionKind ?? "mcq");
  const isMcq = kind === "mcq";

  return (
    <form
      className="grid w-full gap-3 rounded-lg border border-primary/30 bg-primary-soft/30 p-3 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const read = (name: string) => String(form.get(name) ?? "");
        onSave({
          prompt: read("prompt"),
          questionKind: kind,
          expectedAnswer: isMcq ? "" : read("expectedAnswer"),
          answerHint: isMcq ? "" : read("answerHint"),
          options: isMcq ? [1, 2, 3, 4].map((index) => read(`option${index}`)) : [],
          correctOption: isMcq ? Number(read("correctOption")) : 0,
          concept: read("concept"),
          difficulty: read("difficulty"),
          type: normalizeQuestionType(read("type")),
          chapterId: read("chapterId"),
          topicId: read("topicId"),
          position: Number(read("position")),
        });
      }}
    >
      <label className="flex flex-col gap-1 text-sm sm:col-span-2">
        <span className="text-sm text-muted-foreground">Prompt</span>
        <input name="prompt" defaultValue={question.prompt} required className={inputClass} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-sm text-muted-foreground">Question kind</span>
        <select
          name="questionKind"
          value={kind}
          onChange={(event) => setKind(event.target.value as QuestionKindValue)}
          className={inputClass}
        >
          {QUESTION_KINDS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-sm text-muted-foreground">Difficulty</span>
        <select name="difficulty" defaultValue={question.difficulty} className={inputClass}>
          {DIFFICULTIES.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-sm text-muted-foreground">Style</span>
        <select name="type" defaultValue={normalizeQuestionType(question.type)} className={inputClass}>
          {STYLE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-sm text-muted-foreground">Concept</span>
        <input name="concept" defaultValue={question.concept} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-sm text-muted-foreground">Order</span>
        <input
          name="position"
          type="number"
          min="0"
          defaultValue={question.position}
          className={inputClass}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-sm text-muted-foreground">Chapter</span>
        <select name="chapterId" defaultValue={question.chapterId} className={inputClass}>
          {chapters.map((chapter) => (
            <option key={chapter.id} value={chapter.id}>
              {chapter.title}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-sm text-muted-foreground">Topic</span>
        <select name="topicId" defaultValue={question.topicId} className={inputClass}>
          {topics.map((topic) => (
            <option key={topic.id} value={topic.id}>
              {topic.title}
            </option>
          ))}
        </select>
      </label>

      {isMcq ? (
        <>
          {[1, 2, 3, 4].map((index) => (
            <label key={index} className="flex flex-col gap-1 text-sm">
              <span className="text-sm text-muted-foreground">Option {index}</span>
              <input
                name={`option${index}`}
                defaultValue={question.options[index - 1] ?? ""}
                required
                className={inputClass}
              />
            </label>
          ))}
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-sm text-muted-foreground">Correct option</span>
            <select
              name="correctOption"
              defaultValue={String(question.correctOption)}
              className={inputClass}
            >
              {[0, 1, 2, 3].map((value) => (
                <option key={value} value={value}>
                  Option {value + 1}
                </option>
              ))}
            </select>
          </label>
        </>
      ) : (
        <>
          <label className="flex flex-col gap-1 text-sm sm:col-span-2">
            <span className="text-sm text-muted-foreground">Expected answer (required)</span>
            <textarea
              name="expectedAnswer"
              defaultValue={question.expectedAnswer ?? ""}
              required
              className={`${inputClass} min-h-24`}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm sm:col-span-2">
            <span className="text-sm text-muted-foreground">Answer hint</span>
            <input
              name="answerHint"
              defaultValue={question.answerHint ?? ""}
              className={inputClass}
            />
          </label>
        </>
      )}

      <div className="flex items-center gap-2 sm:col-span-2">
        <Button className="min-h-11" size="sm" type="submit">
          <Save /> Save
        </Button>
        <Button className="min-h-11" size="sm" variant="ghost" type="button" onClick={onCancel}>
          <X /> Cancel
        </Button>
      </div>
    </form>
  );
}

function QuestionRow({
  question,
  chapters,
  topics,
}: {
  question: CatalogQuestion;
  chapters: CatalogChapter[];
  topics: CatalogTopic[];
}) {
  const [editing, setEditing] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const action = useAdminAction();

  const update = useCatalogMutation((input: { id: string; patch: Record<string, unknown> }) =>
    catalogService.updateQuestion(input.id, input.patch),
  );
  const remove = useCatalogMutation(catalogService.deleteQuestion);
  const uploadImage = useCatalogMutation((file: File) =>
    catalogService.uploadQuestionAsset(question.id, "image", file),
  );
  const uploadPdf = useCatalogMutation((file: File) =>
    catalogService.uploadQuestionAsset(question.id, "pdf", file),
  );
  const removeAsset = useCatalogMutation((kind: "image" | "pdf") =>
    catalogService.removeQuestionAsset(question.id, kind),
  );

  if (editing) {
    return (
      <QuestionEditor
        question={question}
        chapters={chapters}
        topics={topics}
        onCancel={() => setEditing(false)}
        onSave={(values) => {
          const chapterId = resolveQuestionScope(
            question.subjectId,
            values.chapterId,
            values.topicId,
            chapters,
            topics,
            action,
          );
          if (!chapterId) return;
          const patch: Record<string, unknown> = {
            prompt: values.prompt,
            questionKind: values.questionKind,
            concept: values.concept,
            difficulty: values.difficulty,
            type: values.type,
            chapterId,
            topicId: values.topicId,
            position: values.position,
          };
          if (values.questionKind === "mcq") {
            if (values.options.some((option) => !option.trim())) {
              action.fail(new Error("Fill all four options for an MCQ."));
              return;
            }
            patch.options = values.options;
            patch.correctOption = values.correctOption;
            patch.expectedAnswer = null;
            patch.answerHint = null;
          } else {
            if (!values.expectedAnswer.trim()) {
              action.fail(new Error("An expected answer is required for short/long answer questions."));
              return;
            }
            patch.expectedAnswer = values.expectedAnswer;
            patch.answerHint = values.answerHint || null;
          }
          update.mutate(
            { id: question.id, patch },
            {
              onError: action.fail,
              onSuccess: () => {
                setEditing(false);
                action.done("Question updated.");
              },
            },
          );
        }}
      />
    );
  }

  return (
    <div className="space-y-2 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm">{question.prompt}</p>
          <p className="text-sm text-muted-foreground">
            Kind: {questionKindLabel(question.questionKind)} · Difficulty: {question.difficulty} ·
            Style: {questionTypeLabel(question.type)}
            {question.questionKind === "mcq"
              ? ` · correct option ${question.correctOption + 1}`
              : ` · expected answer: ${question.expectedAnswer?.trim() || "none"}`}
          </p>
        </div>
        <div className="flex items-center gap-1">
          {question.imageUrl && (
            <Badge variant="muted">
              <ImageIcon className="size-3" /> image
            </Badge>
          )}
          {question.attachmentUrl && (
            <Badge variant="muted">
              <FileText className="size-3" /> PDF
            </Badge>
          )}
          <Button size="icon" variant="ghost" onClick={() => setEditing(true)}>
            <Pencil className="size-4" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            onClick={() => remove.mutate(question.id, { onError: action.fail })}
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="file"
          accept="image/*"
          className="w-full min-h-11 px-3 py-2.5 text-sm"
          onChange={(event) => setImageFile(event.target.files?.[0] ?? null)}
        />
        <Button
          size="sm"
          variant="outline"
          disabled={!imageFile}
          onClick={() =>
            imageFile &&
            uploadImage.mutate(imageFile, {
              onError: action.fail,
              onSuccess: () => {
                setImageFile(null);
                action.done("Question image uploaded.");
              },
            })
          }
        >
          Upload image
        </Button>
        {question.imageUrl && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              removeAsset.mutate("image", {
                onError: action.fail,
                onSuccess: () => action.done("Question image removed."),
              })
            }
          >
            Remove image
          </Button>
        )}
        <input
          type="file"
          accept="application/pdf"
          className="w-full min-h-11 px-3 py-2.5 text-sm"
          onChange={(event) => setPdfFile(event.target.files?.[0] ?? null)}
        />
        <Button
          size="sm"
          variant="outline"
          disabled={!pdfFile}
          onClick={() =>
            pdfFile &&
            uploadPdf.mutate(pdfFile, {
              onError: action.fail,
              onSuccess: () => {
                setPdfFile(null);
                action.done("Question PDF uploaded.");
              },
            })
          }
        >
          Upload PDF
        </Button>
        {question.attachmentUrl && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              removeAsset.mutate("pdf", {
                onError: action.fail,
                onSuccess: () => action.done("Question PDF removed."),
              })
            }
          >
            Remove PDF
          </Button>
        )}
      </div>
    </div>
  );
}

function QuestionPanel() {
  const { data: subjects = [] } = useSubjects();
  const [subjectId, setSubjectId] = useState("");
  const { data: chapters = [] } = useChapters(subjectId || undefined);
  const [chapterId, setChapterId] = useState("");
  const { data: topics = [] } = useTopics({
    subjectId: subjectId || undefined,
    chapterId: chapterId || undefined,
  });
  const [topicId, setTopicId] = useState("");
  const [kindFilter, setKindFilter] = useState<QuestionKindValue | "">("");
  const [typeFilter, setTypeFilter] = useState<QuestionTypeValue[]>([]);
  const [difficultyFilter, setDifficultyFilter] = useState<DifficultyLevelValue | "mixed">("mixed");
  const [newKind, setNewKind] = useState<QuestionKindValue>("mcq");
  // Direct MCQs are the common case; an explicit style choice sticks until reset.
  const [newStyle, setNewStyle] = useState<QuestionTypeValue>(DIRECT_STYLE);
  const [bulkKind, setBulkKind] = useState<QuestionKindValue>("mcq");
  const [bulkExpectedAnswer, setBulkExpectedAnswer] = useState("");
  const [bulkAnswerHint, setBulkAnswerHint] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 50;
  const offset = (page - 1) * pageSize;
  const scope = {
    subjectId: subjectId || undefined,
    chapterId: chapterId || undefined,
    topicId: topicId || undefined,
  };
  const filtersActive =
    Boolean(kindFilter) || typeFilter.length > 0 || difficultyFilter !== "mixed";
  // The list endpoint accepts questionKinds (CSV/array), types (CSV/array) and
  // difficultyMode. `types` is extended locally until the catalog hook/service
  // expose it in their scope types; the service already serialises extra scope
  // fields as query params. The local filter below remains the fallback.
  type QuestionScope = Parameters<typeof useCatalogQuestions>[0] & {
    types?: QuestionTypeValue[];
  };
  const questionScope: QuestionScope = {
    ...scope,
    ...(kindFilter ? { questionKinds: [kindFilter] } : {}),
    ...(typeFilter.length ? { types: typeFilter } : {}),
    ...(difficultyFilter !== "mixed" ? { difficultyMode: difficultyFilter } : {}),
    limit: filtersActive ? 2000 : pageSize,
    offset: filtersActive ? 0 : offset,
    includeTotal: true,
  };
  const { data: questionData, refetch: refetchQuestions } = useCatalogQuestions(questionScope);
  useEffect(() => {
    if (filtersActive) void refetchQuestions();
  }, [kindFilter, typeFilter, difficultyFilter, filtersActive, refetchQuestions]);
  const fetchedQuestions = Array.isArray(questionData) ? questionData : (questionData?.items ?? []);
  const matchingQuestions = filtersActive
    ? fetchedQuestions.filter(
        (question) =>
          (!kindFilter || question.questionKind === kindFilter) &&
          (typeFilter.length === 0 || typeFilter.includes(normalizeQuestionType(question.type))) &&
          (difficultyFilter === "mixed" || question.difficulty === difficultyFilter),
      )
    : fetchedQuestions;
  const questions = filtersActive
    ? matchingQuestions.slice((page - 1) * pageSize, page * pageSize)
    : fetchedQuestions;
  const total = filtersActive
    ? matchingQuestions.length
    : Array.isArray(questionData)
      ? fetchedQuestions.length
      : (questionData?.total ?? fetchedQuestions.length);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const action = useAdminAction();

  const createQuestion = useCatalogMutation(catalogService.createQuestion);
  const bulkUpload = useCatalogMutation(catalogService.uploadQuestions);
  const bulkDelete = useCatalogMutation(() => catalogService.deleteQuestions({ ...scope, confirm: "DELETE" } as any));

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="grid gap-3 pt-6 sm:grid-cols-2 lg:grid-cols-5">
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            <span>Subject</span>
            <select
              className={inputClass}
              value={subjectId}
              onChange={(event) => {
                setSubjectId(event.target.value);
                setChapterId("");
                setTopicId("");
                setPage(1);
              }}
            >
              <option value="">Select subject</option>
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            <span>Chapter</span>
            <select
              className={inputClass}
              value={chapterId}
              onChange={(event) => {
                setChapterId(event.target.value);
                setTopicId("");
                setPage(1);
              }}
              disabled={!subjectId}
            >
              <option value="">All chapters</option>
              {chapters.map((chapter) => (
                <option key={chapter.id} value={chapter.id}>
                  {chapter.title}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            <span>Topic</span>
            <select
              className={inputClass}
              value={topicId}
              onChange={(event) => {
                setTopicId(event.target.value);
                setPage(1);
              }}
              disabled={!subjectId}
            >
              <option value="">All topics</option>
              {topics.map((topic) => (
                <option key={topic.id} value={topic.id}>
                  {topic.title}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            <span>Question kind</span>
            <select
              className={inputClass}
              value={kindFilter}
              onChange={(event) => {
                setKindFilter(event.target.value as QuestionKindValue | "");
                setPage(1);
              }}
            >
              <option value="">All kinds</option>
              {QUESTION_KINDS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            <span>Difficulty mode</span>
            <select
              className={inputClass}
              value={difficultyFilter}
              onChange={(event) => {
                setDifficultyFilter(event.target.value as DifficultyLevelValue | "mixed");
                setPage(1);
              }}
            >
              {DIFFICULTY_MODES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <div className="space-y-2 sm:col-span-2 lg:col-span-5">
            <p className="text-sm text-muted-foreground">
              Question styles (none selected = all styles)
            </p>
            <div className="flex flex-wrap gap-2">
              {STYLE_OPTIONS.map((style) => {
                const checked = typeFilter.includes(style.value);
                return (
                  <button
                    key={style.value}
                    type="button"
                    aria-pressed={checked}
                    onClick={() => {
                      setTypeFilter((current) =>
                        current.includes(style.value)
                          ? current.filter((item) => item !== style.value)
                          : [...current, style.value],
                      );
                      setPage(1);
                    }}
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
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Bulk quiz upload</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              const formElement = event.currentTarget;
              const form = new FormData(formElement);
              try {
                const resolvedChapterId = resolveQuestionScope(
                  subjectId,
                  chapterId,
                  topicId,
                  chapters,
                  topics,
                  action,
                );
                if (!resolvedChapterId) return;
                const raw = JSON.parse(String(form.get("quizJson") ?? ""));
                if (!Array.isArray(raw) || raw.length === 0) {
                  throw new Error("Paste a JSON array with at least one question.");
                }
                const questionsToCreate = raw.map((item: Record<string, unknown>, index: number) => {
                  const kind = (item.questionKind as QuestionKindValue) ?? bulkKind;
                  const expectedAnswer =
                    item.expectedAnswer === undefined
                      ? bulkExpectedAnswer
                      : String(item.expectedAnswer ?? "");
                  const answerHint =
                    item.answerHint === undefined ? bulkAnswerHint : String(item.answerHint ?? "");
                  const base = {
                    subjectId,
                    chapterId: resolvedChapterId,
                    topicId,
                    prompt: String(item.prompt ?? ""),
                    concept: String(item.concept ?? ""),
                    difficulty: item.difficulty ?? "moderate",
                    type: normalizeQuestionType(String(item.type ?? "conceptual")),
                    questionKind: kind,
                    position: Number(item.position ?? index),
                  };
                  if (kind === "mcq") {
                    return {
                      ...base,
                      options: item.options,
                      correctOption: Number(item.correctOption ?? 0),
                    };
                  }
                  return {
                    ...base,
                    expectedAnswer,
                    answerHint: answerHint || null,
                  };
                });
                const missingAnswer = questionsToCreate.findIndex(
                  (question) =>
                    question.questionKind !== "mcq" &&
                    !String((question as { expectedAnswer?: string }).expectedAnswer ?? "").trim(),
                );
                if (missingAnswer >= 0) {
                  throw new Error(
                    `Question ${missingAnswer + 1}: expectedAnswer is required for short/long answers.`,
                  );
                }
                bulkUpload.mutate(questionsToCreate, {
                  onError: action.fail,
                  onSuccess: (result) => {
                    action.done(`${result.count} questions uploaded.`);
                    formElement.reset();
                    setBulkKind("mcq");
                    setBulkExpectedAnswer("");
                    setBulkAnswerHint("");
                  },
                });
              } catch (error) {
                action.fail(
                  error instanceof Error ? error.message : "That JSON could not be parsed.",
                );
              }
            }}
          >
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-sm text-muted-foreground">Question kind (JSON items may override)</span>
              <select
                className={inputClass}
                value={bulkKind}
                onChange={(event) => setBulkKind(event.target.value as QuestionKindValue)}
              >
                {QUESTION_KINDS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            {bulkKind === "mcq" ? (
              <p className="self-end text-sm text-muted-foreground">
                MCQs need four unique options and a correctOption index from 0 to 3.
              </p>
            ) : (
              <div className="grid gap-3 sm:col-span-2">
                <label className="flex flex-col gap-1 text-sm">
                  <span className="text-sm text-muted-foreground">Default expected answer</span>
                  <textarea
                    className={`${inputClass} min-h-24`}
                    value={bulkExpectedAnswer}
                    onChange={(event) => setBulkExpectedAnswer(event.target.value)}
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="text-sm text-muted-foreground">Default answer hint</span>
                  <input
                    className={inputClass}
                    value={bulkAnswerHint}
                    onChange={(event) => setBulkAnswerHint(event.target.value)}
                  />
                </label>
              </div>
            )}
            <label className="flex flex-col gap-1 text-sm sm:col-span-2">
              <span className="text-sm text-muted-foreground">Questions JSON</span>
              <textarea
                name="quizJson"
                rows={7}
                className={`${inputClass} min-h-[min(320px,45vh)] font-mono text-sm`}
                placeholder={
                  '[{"prompt":"...","questionKind":"mcq","options":["a","b","c","d"],"correctOption":0,"difficulty":"easy","type":"conceptual"},{"prompt":"...","questionKind":"short_answer","expectedAnswer":"...","answerHint":"..."}]'
                }
              />
            </label>
            <p className="text-sm text-muted-foreground sm:col-span-2">
              Subject, chapter and topic come from the selectors above. Each item accepts prompt,
              concept, difficulty, type (style), questionKind, options + correctOption for MCQs, or
              expectedAnswer + answerHint for short/long answers. Non-MCQ items need a non-empty
              expectedAnswer.
            </p>
            <div className="sm:col-span-2">
              <Button className="min-h-11" type="submit" disabled={!subjectId || !topicId || bulkUpload.isPending}>
                <Plus /> Upload questions
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Add a question</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              const formElement = event.currentTarget;
              const form = new FormData(formElement);
              const base: Record<string, unknown> = {
                subjectId,
                prompt: String(form.get("prompt") ?? ""),
                concept: String(form.get("concept") ?? ""),
                difficulty: String(form.get("difficulty") ?? "moderate"),
                type: newStyle,
                questionKind: newKind,
              };
              if (newKind === "mcq") {
                const options = [1, 2, 3, 4].map((index) =>
                  String(form.get(`option${index}`) ?? ""),
                );
                if (options.some((option) => !option.trim())) {
                  action.fail(new Error("Fill all four options."));
                  return;
                }
                base.options = options;
                base.correctOption = Number(form.get("correct") ?? 0);
              } else {
                const expectedAnswer = String(form.get("expectedAnswer") ?? "");
                if (!expectedAnswer.trim()) {
                  action.fail(new Error("An expected answer is required for short/long answers."));
                  return;
                }
                base.expectedAnswer = expectedAnswer;
                base.answerHint = String(form.get("answerHint") ?? "") || null;
              }
              const resolvedChapterId = resolveQuestionScope(
                subjectId,
                chapterId,
                topicId,
                chapters,
                topics,
                action,
              );
              if (!resolvedChapterId) return;
              createQuestion.mutate(
                { ...base, chapterId: resolvedChapterId, topicId },
                {
                  onError: action.fail,
                  onSuccess: () => {
                    action.done("Question added.");
                    formElement.reset();
                    setNewKind("mcq");
                    setNewStyle(DIRECT_STYLE);
                  },
                },
              );
            }}
          >
            <label className="flex flex-col gap-1 text-sm sm:col-span-2">
              <span className="text-sm text-muted-foreground">Question prompt</span>
              <input name="prompt" required placeholder="Question prompt" className={inputClass} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-sm text-muted-foreground">Question kind</span>
              <select
                className={inputClass}
                value={newKind}
                onChange={(event) => setNewKind(event.target.value as QuestionKindValue)}
              >
                {QUESTION_KINDS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-sm text-muted-foreground">Concept</span>
              <input name="concept" placeholder="Concept / topic label" className={inputClass} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-sm text-muted-foreground">Difficulty</span>
              <select name="difficulty" className={inputClass}>
                {DIFFICULTIES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-sm text-muted-foreground">Style</span>
              <select
                name="type"
                className={inputClass}
                value={newStyle}
                onChange={(event) => setNewStyle(normalizeQuestionType(event.target.value))}
              >
                {STYLE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            {newKind === "mcq" ? (
              <>
                {[1, 2, 3, 4].map((index) => (
                  <label key={index} className="flex flex-col gap-1 text-sm">
                    <span className="text-sm text-muted-foreground">Option {index}</span>
                    <input
                      name={`option${index}`}
                      required
                      placeholder={`Option ${index}`}
                      className={inputClass}
                    />
                  </label>
                ))}
                <label className="flex flex-col gap-1 text-sm">
                  <span className="text-sm text-muted-foreground">Correct option</span>
                  <select name="correct" className={inputClass}>
                    {[0, 1, 2, 3].map((value) => (
                      <option key={value} value={value}>
                        Option {value + 1}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            ) : (
              <>
                <label className="flex flex-col gap-1 text-sm sm:col-span-2">
                  <span className="text-sm text-muted-foreground">Expected answer (required)</span>
                  <textarea
                    name="expectedAnswer"
                    required
                    className={`${inputClass} min-h-24`}
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm sm:col-span-2">
                  <span className="text-sm text-muted-foreground">Answer hint</span>
                  <input name="answerHint" className={inputClass} />
                </label>
              </>
            )}
            <div className="sm:col-span-2">
              <Button className="min-h-11" type="submit" disabled={!subjectId || !chapterId || !topicId}>
                <Plus /> Add question
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Questions</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3">
            <p className="text-sm text-muted-foreground">
              {total} question{total === 1 ? "" : "s"} in selected filter. Page {page} of {totalPages}.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</Button>
              <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>Next</Button>
              <Button
                size="sm"
                variant="destructive"
                disabled={bulkDelete.isPending || total === 0 || (!subjectId && !chapterId && !topicId)}
                onClick={() => {
                  const scopeLabel = topicId ? "selected topic" : chapterId ? "selected chapter" : subjectId ? "selected subject" : "selected filter";
                  if (!window.confirm(`Delete ALL ${total} questions in ${scopeLabel}? This cannot be undone.`)) return;
                  bulkDelete.mutate(undefined as any, {
                    onError: action.fail,
                    onSuccess: (res: any) => { setPage(1); action.done(`${res.deleted ?? 0} questions deleted.`); },
                  });
                }}
              >
                <Trash2 /> Delete all in filter
              </Button>
            </div>
          </div>
          {questions.map((question) => (
            <QuestionRow
              key={question.id}
              question={question}
              chapters={chapters}
              topics={topics}
            />
          ))}
          {questions.length === 0 && (
            <p className="text-sm text-muted-foreground">No questions in this scope.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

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
