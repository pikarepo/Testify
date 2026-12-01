"use client";

import { catalogService, useSubjectTree } from "app-frontend";
import type { ChapterContent } from "app-shared";
import {
  BookOpen,
  Download,
  ExternalLink,
  FileArchive,
  FileText,
  FolderDown,
  ImageIcon,
  Layers3,
  Link2,
  Search,
} from "lucide-react";
import { useMemo, useState } from "react";

import { focusRing, StatusPill } from "@/components/workspace/primitives";
import { graphemeTruncate } from "@/lib/format";
import { useSignedIn } from "@/lib/use-auth-view";
import { cn } from "@/lib/utils";
import { AccessGate, Empty, Panel, WorkspacePage } from "./ui";
import { useWorkspaceScope } from "./scope";

function contentFileName(content: ChapterContent): string {
  const extension =
    content.kind === "zip"
      ? "zip"
      : content.kind === "pdf"
        ? "pdf"
        : content.kind === "image"
          ? (content.mimeType?.split("/")[1] ?? "img").replace(/[^a-z0-9]/gi, "")
          : "txt";
  const base = graphemeTruncate(
    (content.title || "chapter-content")
      .replace(/[/\\?%*:|"<>]/g, "-")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/(?:\.(?:pdf|zip))+$/i, "")
      .trim(),
    100,
  );
  return `${base || "chapter-content"}.${extension || "bin"}`;
}

function KindIcon({ kind }: { kind: ChapterContent["kind"] }) {
  if (kind === "zip") return <FileArchive className="size-4 shrink-0" aria-hidden />;
  if (kind === "pdf") return <FileText className="size-4 shrink-0" aria-hidden />;
  if (kind === "image") return <ImageIcon className="size-4 shrink-0" aria-hidden />;
  return <Link2 className="size-4 shrink-0" aria-hidden />;
}

function ContentLinks({ contents }: { contents: ChapterContent[] }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function download(content: ChapterContent) {
    setBusy(content.id);
    setError("");
    try {
      const blob = await catalogService.downloadContent(content.id);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = contentFileName(content);
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError("Download failed. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex min-w-0 flex-wrap gap-1.5">
        {contents.map((content) => {
          const external = content.kind === "link" || content.kind === "note";
          const shared = cn(
            "inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-lg border border-border bg-surface px-2 py-1 t-meta text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary-soft hover:text-primary disabled:opacity-50",
            focusRing,
          );
          return external && content.url ? (
            <a
              key={content.id}
              href={content.url}
              target="_blank"
              rel="noreferrer"
              title={content.title}
              className={shared}
            >
              <KindIcon kind={content.kind} />
              <span className="max-w-44 truncate">{content.title}</span>
              <ExternalLink className="size-3 shrink-0" aria-hidden />
            </a>
          ) : (
            <button
              key={content.id}
              type="button"
              disabled={busy === content.id}
              onClick={() => void download(content)}
              title={`Download ${content.title}`}
              className={shared}
            >
              <KindIcon kind={content.kind} />
              <span className="max-w-44 truncate">{content.title}</span>
              <Download className="size-3 shrink-0" aria-hidden />
            </button>
          );
        })}
      </div>
      {error && <p className="text-fluid-2xs text-destructive">{error}</p>}
    </div>
  );
}

export function ContentPage() {
  const signedIn = useSignedIn();
  const { subjects, loadingSubjects, needsClass } = useWorkspaceScope();
  const [subjectId, setSubjectId] = useState("");
  const [query, setQuery] = useState("");
  const [chapterLimit, setChapterLimit] = useState(12);

  const selectedSubjectId = subjectId || subjects[0]?.id || "";
  const { data: tree, isLoading, isError, refetch } = useSubjectTree(selectedSubjectId);

  const chapters = useMemo(() => tree?.chapters ?? [], [tree]);
  const needle = query.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      chapters.filter(
        (chapter) =>
          !needle ||
          chapter.title.toLowerCase().includes(needle) ||
          chapter.topics.some((topic) => topic.title.toLowerCase().includes(needle)),
      ),
    [chapters, needle],
  );
  const visible = filtered.slice(0, chapterLimit);
  const withContent = chapters.filter((chapter) => chapter.contents.length > 0).length;

  if (!signedIn) {
    return (
      <AccessGate
        title="Sign in to open study content"
        description="Chapter notes, slides and links are available to students in your class."
        action="signin"
      />
    );
  }

  if (needsClass) {
    return (
      <AccessGate
        title="Class assignment required"
        description="Study content follows your class subjects. Ask an administrator to assign it."
        action="class"
      />
    );
  }

  return (
    <WorkspacePage
      icon={FolderDown}
      title="Study content"
      description="Notes, slides and links uploaded for each chapter."
      meta={
        <>
          <span className="rounded-full bg-primary-soft px-2.5 py-0.5 font-medium text-primary">
            {chapters.length} chapters
          </span>
          <span>{withContent} with downloads</span>
        </>
      }
    >
      <Panel
        title="Choose a subject"
        description="Content is grouped by chapter, with topics listed underneath."
        actions={
          <label className="relative block w-44 sm:w-56">
            <span className="sr-only">Search chapters and topics</span>
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setChapterLimit(12);
              }}
              placeholder="Search chapters"
              className="h-8 w-full rounded-lg border border-border bg-surface pl-8 pr-2.5 text-fluid-2xs outline-none focus:border-primary/50"
            />
          </label>
        }
      >
        {loadingSubjects ? (
          <div className="flex flex-wrap gap-1.5">
            {[0, 1, 2].map((key) => (
              <span key={key} className="h-8 w-28 animate-pulse rounded-full bg-muted" />
            ))}
          </div>
        ) : subjects.length === 0 ? (
          <Empty icon={BookOpen} title="No subjects assigned to your class yet." />
        ) : (
          <div className="flex min-w-0 flex-wrap gap-1.5">
            {subjects.map((subject) => (
              <button
                key={subject.id}
                type="button"
                aria-pressed={selectedSubjectId === subject.id}
                onClick={() => setSubjectId(subject.id)}
                className={cn(
                  "inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-fluid-2xs font-medium transition-colors",
                  selectedSubjectId === subject.id
                    ? "border-primary/30 bg-primary-soft text-primary"
                    : "border-border bg-surface text-muted-foreground hover:border-primary/30 hover:text-foreground",
                )}
              >
                <span className="min-w-0 truncate">{subject.name}</span>
              </button>
            ))}
          </div>
        )}
      </Panel>

      <Panel
        title={tree?.subject.name ?? "Chapters"}
        description="Download a chapter's files, or open a link in a new tab."
        count={filtered.length}
        flush
        footer={
          filtered.length > chapterLimit ? (
            <button
              type="button"
              onClick={() => setChapterLimit((value) => value + 12)}
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-fluid-2xs font-medium text-primary transition-colors hover:bg-primary-soft"
            >
              Show {Math.min(12, filtered.length - chapterLimit)} more
            </button>
          ) : undefined
        }
      >
        {isLoading ? (
          <div className="card-body space-y-2">
            {[0, 1, 2].map((key) => (
              <div key={key} className="h-16 animate-pulse rounded-lg bg-muted" />
            ))}
          </div>
        ) : isError ? (
          <div className="card-body">
            <Empty
              icon={FolderDown}
              title="Could not load this subject's content."
              action={
                <button
                  type="button"
                  onClick={() => void refetch()}
                  className="rounded-lg border border-border px-3 py-1.5 text-fluid-2xs font-medium text-primary"
                >
                  Try again
                </button>
              }
            />
          </div>
        ) : visible.length === 0 ? (
          <div className="card-body">
            <Empty
              icon={FolderDown}
              title={needle ? "No chapters match that search." : "No chapters in this subject yet."}
            />
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {visible.map((chapter) => (
              <li key={chapter.id} className="min-w-0 px-4 py-3">
                <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate t-body font-medium" title={chapter.title}>
                      {chapter.title}
                    </p>
                    {chapter.description && (
                      <p className="mt-0.5 line-clamp-2 t-meta text-muted-foreground">
                        {chapter.description}
                      </p>
                    )}
                  </div>
                  <StatusPill tone={chapter.contents.length ? "primary" : "neutral"}>
                    {chapter.contents.length
                      ? `${chapter.contents.length} file${chapter.contents.length === 1 ? "" : "s"}`
                      : "No files"}
                  </StatusPill>
                </div>
                {chapter.topics.length > 0 && (
                  <div className="mt-2 flex min-w-0 flex-wrap gap-1">
                    {chapter.topics.slice(0, 8).map((topic) => (
                      <span
                        key={topic.id}
                        className="max-w-48 truncate rounded-md bg-muted px-1.5 py-0.5 t-meta text-muted-foreground"
                        title={topic.title}
                      >
                        {topic.title}
                      </span>
                    ))}
                    {chapter.topics.length > 8 && (
                      <span className="rounded-md bg-muted px-1.5 py-0.5 t-meta text-muted-foreground">
                        +{chapter.topics.length - 8}
                      </span>
                    )}
                  </div>
                )}
                {chapter.contents.length > 0 && (
                  <div className="mt-2">
                    <ContentLinks contents={chapter.contents} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <p className="flex items-center gap-1.5 t-meta text-muted-foreground">
        <Layers3 className="size-3.5" aria-hidden />
        Files are served through short-lived signed links, so downloads stay private to your class.
      </p>
    </WorkspacePage>
  );
}
