"use client";

import type {
  CatalogChapter,
  CatalogTopic,
  DifficultyLevelValue,
  DifficultyModeValue,
  QuestionKindValue,
  QuestionTypeValue,
} from "app-shared";
import { QUESTION_TYPES } from "app-shared";
import { useToast } from "@/components/toast-provider";

const inputClass =
  "w-full min-h-11 rounded-xl border border-input bg-surface px-3 py-2.5 text-sm shadow-2xs transition-[color,background-color,border-color,box-shadow] duration-200 ease-out outline-none focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-ring/20";
const fieldInput = inputClass;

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

export {
  DIFFICULTIES,
  DIFFICULTY_MODES,
  DIRECT_STYLE,
  errorMessage,
  fieldInput,
  inputClass,
  NON_STYLE_VALUES,
  normalizeQuestionType,
  normalizeStyleKey,
  QUESTION_KINDS,
  questionKindLabel,
  questionTypeLabel,
  resolveQuestionScope,
  Row,
  STYLE_ALIASES,
  STYLE_KEYS,
  STYLE_OPTIONS,
  useAdminAction,
};