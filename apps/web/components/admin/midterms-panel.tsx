"use client";

import {
  catalogService,
  useAllChapters,
  useCatalogMutation,
  useMidterms,
  useSemesters,
  useSubjects,
} from "app-frontend";
import type { CatalogChapter, Midterm } from "app-shared";
import { Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { useState } from "react";
import { useToast } from "@/components/toast-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const inputClass =
  "min-h-11 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none transition-colors focus:border-primary";
const fieldInput = inputClass;

function Row({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
      {children}
    </div>
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "That action failed. Please try again.";
}

function useAdminAction() {
  const { show } = useToast();
  return {
    fail: (error: unknown) => show(errorMessage(error), "error"),
    done: (message: string) => show(message, "success"),
  };
}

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

export function MidtermsPanel() {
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
