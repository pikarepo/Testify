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
import { AssignmentsPanel } from "./assignments-panel";
import { SetupPanel } from "./setup-panel";
import { SubjectPanel } from "./subject-panel";
import { UsersPanel } from "./users-panel";
import { ImportPanel } from "./import-panel";

// ── Semesters, classes and subject assignment ────────────────────────────────


// ── Class enrollment ─────────────────────────────────────────────────────────

// ── Subjects, chapters, topics and weights ───────────────────────────────────


// ── Chapter content (PDF / image) ────────────────────────────────────────────


// ── Question manager ─────────────────────────────────────────────────────────


// ── Quiz assignments ─────────────────────────────────────────────────────────

// ── Users: edit profiles, roles, classrooms and access ───────────────────────


/**
 * Builds the template for the scope currently selected in the filters.
 *
 * The editor used to load a hardcoded "Applied Physics" payload whatever the
 * filters said, so importing into a chosen subject still carried that stray
 * subject (and a stray "Midterm 1"). The subject now comes from the selection;
 * with nothing selected the placeholders are empty so the API rejects the
 * import instead of creating a subject nobody asked for.
 */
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
