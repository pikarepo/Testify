"use client";

import { useState } from "react";
import { AssignmentsPanel } from "./assignments-panel";
import { ContentPanel } from "./content-panel";
import { EnrollmentPanel } from "./enrollment-panel";
import { ImportPanel } from "./import-panel";
import { MidtermsPanel } from "./midterms-panel";
import { QuestionPanel } from "./question-panel";
import { SetupPanel } from "./setup-panel";
import { SubjectPanel } from "./subject-panel";
import { UsersPanel } from "./users-panel";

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