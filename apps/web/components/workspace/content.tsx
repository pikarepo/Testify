'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useSubjectTree } from 'app-frontend';
import type { ChapterContent, ChapterContentFolder } from 'app-shared';
import {
  BookOpen,
  Check,
  ChevronDown,
  Download,
  ExternalLink,
  FileArchive,
  FileText,
  Folder,
  FolderDown,
  ImageIcon,
  Layers3,
  Link2,
  Loader2,
} from 'lucide-react';
import { useMemo, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { focusRing, StatusPill } from '@/components/workspace/primitives';
import { useOfflineDownloads } from '@/lib/student/hooks';
import { downloadContent, openOfflineDownload, removeOfflineDownload } from '@/lib/student/offline';
import { cn } from '@/lib/utils';
import { useWorkspaceScope } from './scope';
import { AccessGate, Empty, Panel, WorkspacePage } from './ui';

function KindIcon({ kind }: { kind: ChapterContent['kind'] }) {
  if (kind === 'zip') return <FileArchive className="size-4 shrink-0" aria-hidden />;
  if (kind === 'pdf') return <FileText className="size-4 shrink-0" aria-hidden />;
  if (kind === 'image') return <ImageIcon className="size-4 shrink-0" aria-hidden />;
  return <Link2 className="size-4 shrink-0" aria-hidden />;
}

function ContentLinks({
  contents,
  saveOffline,
}: {
  contents: ChapterContent[];
  saveOffline: boolean;
}) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  async function download(content: ChapterContent) {
    setBusy(content.id);
    setError('');
    try {
      await downloadContent(content, { saveOffline });
      if (saveOffline) {
        await queryClient.invalidateQueries({ queryKey: ['guest', 'downloads'] });
      }
    } catch {
      setError('Download failed. Try again.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="min-w-0 space-y-2">
      <div className="flex min-w-0 flex-wrap gap-2">
        {contents.map((content) => {
          const external = content.kind === 'link' || content.kind === 'note';
          const isBusy = busy === content.id;
          const shared = cn(
            buttonVariants({ variant: 'outline', size: 'xs' }),
            'h-auto min-h-8 max-w-full px-2.5 py-1.5 text-fluid-2xs',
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
              <span dir="auto" className="max-w-48 truncate">
                {content.title}
              </span>
              <ExternalLink className="size-3 shrink-0 text-muted-foreground" aria-hidden />
            </a>
          ) : (
            <button
              key={content.id}
              type="button"
              disabled={isBusy}
              onClick={() => void download(content)}
              title={`Download ${content.title}`}
              className={shared}
            >
              <KindIcon kind={content.kind} />
              <span dir="auto" className="max-w-48 truncate">
                {content.title}
              </span>
              {isBusy ? (
                <Loader2 className="size-3 shrink-0 animate-spin" aria-hidden />
              ) : (
                <Download className="size-3 shrink-0 text-muted-foreground" aria-hidden />
              )}
            </button>
          );
        })}
      </div>
      {error && <p className="text-fluid-2xs text-destructive">{error}</p>}
    </div>
  );
}

function ChapterContentGroups({
  contents,
  folders,
  saveOffline,
}: {
  contents: ChapterContent[];
  folders: ChapterContentFolder[];
  saveOffline: boolean;
}) {
  if (folders.length === 0) {
    return <ContentLinks contents={contents} saveOffline={saveOffline} />;
  }
  const rootContents = contents.filter((content) => !content.folderId);
  return (
    <div className="space-y-2.5">
      {folders.map((folder) => {
        const items = contents.filter((content) => content.folderId === folder.id);
        const suffix = items.length === 1 ? '' : 's';
        return (
          <section
            key={folder.id}
            className="min-w-0 rounded-xl border border-border/60 bg-surface-muted/40 p-2.5"
          >
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-1.5">
                <Folder className="size-3.5 shrink-0 text-primary" aria-hidden />
                <span dir="auto" className="truncate text-fluid-xs font-medium">
                  {folder.name}
                </span>
              </span>
              <StatusPill tone={items.length ? 'primary' : 'neutral'}>
                {items.length} file{suffix}
              </StatusPill>
            </div>
            {items.length > 0 ? (
              <div className="mt-2">
                <ContentLinks contents={items} saveOffline={saveOffline} />
              </div>
            ) : (
              <p className="mt-1.5 text-fluid-2xs text-muted-foreground">
                No files in this folder yet.
              </p>
            )}
          </section>
        );
      })}
      {rootContents.length > 0 && (
        <section className="min-w-0 rounded-xl border border-border/60 bg-surface-muted/40 p-2.5">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5">
              <Layers3 className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <span className="text-fluid-xs font-medium">Chapter files</span>
            </span>
            <StatusPill tone="neutral">
              {rootContents.length} file{rootContents.length === 1 ? '' : 's'} at root
            </StatusPill>
          </div>
          <div className="mt-2">
            <ContentLinks contents={rootContents} saveOffline={saveOffline} />
          </div>
        </section>
      )}
    </div>
  );
}

export function ContentPage() {
  const queryClient = useQueryClient();
  const { access, subjects, loadingSubjects, needsClass } = useWorkspaceScope();
  const { data: downloads = [] } = useOfflineDownloads(access.isGuest && access.hasClass);
  const [subjectId, setSubjectId] = useState('');
  const [query, setQuery] = useState('');
  const [chapterLimit, setChapterLimit] = useState(12);

  const selectedSubjectId = subjectId || subjects[0]?.id || '';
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

  if (access.loading) {
    return (
      <WorkspacePage
        icon={FolderDown}
        title="Loading workspace"
        description="Checking your class access…"
      >
        <div className="space-y-3">
          <div className="h-24 animate-pulse rounded-2xl bg-muted" />
          <div className="h-40 animate-pulse rounded-2xl bg-muted" />
        </div>
      </WorkspacePage>
    );
  }

  if (needsClass) {
    return (
      <AccessGate
        title="Class access required"
        description="Verify your class enrollment code to open notes and slides for your class."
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
          <Badge variant="primary" size="sm">
            {chapters.length} chapters
          </Badge>
          <span>{withContent} with downloads</span>
        </>
      }
    >
      <Panel
        title="Choose a subject"
        description="Pick a subject, then browse its chapters below."
        className="overflow-hidden"
      >
        {loadingSubjects ? (
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((key) => (
              <div key={key} className="h-14 animate-pulse rounded-xl bg-muted" />
            ))}
          </div>
        ) : subjects.length === 0 ? (
          <Empty icon={BookOpen} title="No subjects assigned to your class yet." />
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {subjects.map((subject) => {
              const active = selectedSubjectId === subject.id;
              return (
                <button
                  key={subject.id}
                  type="button"
                  onClick={() => setSubjectId(subject.id)}
                  aria-pressed={active}
                  className={cn(
                    focusRing,
                    'flex min-w-0 items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-[color,background-color,border-color,box-shadow] duration-200 ease-out',
                    active
                      ? 'border-primary/30 bg-primary-soft/70 text-primary shadow-2xs'
                      : 'border-border/60 bg-surface text-foreground hover:border-primary/30 hover:bg-primary-soft/30',
                  )}
                >
                  <span
                    className={cn(
                      'grid size-8 shrink-0 place-items-center rounded-lg border transition-colors duration-200',
                      active
                        ? 'border-primary/20 bg-primary text-primary-foreground'
                        : 'border-border/60 bg-surface-muted text-muted-foreground',
                    )}
                  >
                    <BookOpen className="size-4" aria-hidden />
                  </span>
                  <span dir="auto" className="min-w-0 flex-1 truncate text-sm font-medium">
                    {subject.name}
                  </span>
                  {active && <Check className="size-4 shrink-0" aria-hidden />}
                </button>
              );
            })}
          </div>
        )}
      </Panel>

      <Panel
        title={tree?.subject.name ?? 'Chapters'}
        description="Download a chapter's files, or open a link in a new tab."
        count={filtered.length}
        flush
        footer={
          filtered.length > chapterLimit ? (
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => setChapterLimit((value) => value + 12)}
            >
              Show {Math.min(12, filtered.length - chapterLimit)} more
            </Button>
          ) : undefined
        }
      >
        {isLoading ? (
          <div className="card-body space-y-2.5">
            {[0, 1, 2].map((key) => (
              <div key={key} className="h-16 animate-pulse rounded-xl bg-muted" />
            ))}
          </div>
        ) : isError ? (
          <div className="card-body">
            <Empty
              icon={FolderDown}
              title="Could not load this subject's content."
              action={
                <Button variant="outline" size="sm" onClick={() => void refetch()}>
                  Try again
                </Button>
              }
            />
          </div>
        ) : visible.length === 0 ? (
          <div className="card-body">
            <Empty
              icon={FolderDown}
              title={needle ? 'No chapters match that search.' : 'No chapters in this subject yet.'}
              action={
                needle ? (
                  <Button variant="outline" size="sm" onClick={() => setQuery('')}>
                    Clear search
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {visible.map((chapter) => {
              let contentLabel = 'No files';
              if (chapter.contents.length > 0) {
                const suffix = chapter.contents.length === 1 ? '' : 's';
                contentLabel = `${chapter.contents.length} file${suffix}`;
              }
              return (
                <li key={chapter.id} className="list-row">
                  <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p
                        dir="auto"
                        className="t-body break-words font-medium"
                        title={chapter.title}
                      >
                        {chapter.title}
                      </p>
                      {chapter.description && (
                        <p
                          dir="auto"
                          className="t-meta mt-0.5 line-clamp-2 break-words text-muted-foreground"
                        >
                          {chapter.description}
                        </p>
                      )}
                    </div>
                    <StatusPill tone={chapter.contents.length ? 'primary' : 'neutral'}>
                      {contentLabel}
                    </StatusPill>
                  </div>

                  {/* Downloads stay visible; only the long topic list is folded away. */}
                  {chapter.contents.length > 0 ? (
                    <div className="mt-3">
                      <ChapterContentGroups
                        contents={chapter.contents}
                        folders={chapter.folders ?? []}
                        saveOffline={access.isGuest}
                      />
                    </div>
                  ) : (
                    <p className="t-meta mt-2 text-muted-foreground">No files for this chapter.</p>
                  )}

                  {chapter.topics.length > 0 && (
                    <details className="group mt-3 border-t border-border/70 pt-2.5">
                      <summary className="t-meta flex cursor-pointer list-none items-center justify-between gap-2 text-muted-foreground [&::-webkit-details-marker]:hidden">
                        <span>Topics ({chapter.topics.length})</span>
                        <ChevronDown
                          className="size-3.5 shrink-0 transition-transform group-open:rotate-180"
                          aria-hidden
                        />
                      </summary>
                      <div className="mt-2 flex min-w-0 flex-wrap gap-1.5">
                        {chapter.topics.slice(0, 8).map((topic) => (
                          <Badge
                            key={topic.id}
                            variant="muted"
                            size="sm"
                            className="max-w-full rounded-lg sm:max-w-52"
                            title={topic.title}
                          >
                            <span dir="auto" className="truncate">
                              {topic.title}
                            </span>
                          </Badge>
                        ))}
                        {chapter.topics.length > 8 && (
                          <Badge variant="outline" size="sm" className="rounded-lg">
                            +{chapter.topics.length - 8}
                          </Badge>
                        )}
                      </div>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      {access.isGuest && downloads.length > 0 && (
        <Panel
          title="Available offline"
          description="Files saved in this browser. They stay available without a connection."
          count={downloads.length}
          flush
        >
          <ul className="divide-y divide-border">
            {downloads.map((download) => (
              <li key={download.id} className="list-row flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p dir="auto" className="t-body truncate font-medium">
                    {download.title}
                  </p>
                  <p className="t-meta text-muted-foreground">{download.fileName}</p>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void openOfflineDownload(download.id)}
                  >
                    Open
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      await removeOfflineDownload(download.id);
                      await queryClient.invalidateQueries({ queryKey: ['guest', 'downloads'] });
                    }}
                  >
                    Remove
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <p className="t-meta flex items-center gap-1.5 text-muted-foreground">
        <Layers3 className="size-3.5 shrink-0" aria-hidden />
        Files are served through short-lived signed links, so downloads stay private to your class.
        {access.isGuest ? ' Guest downloads are also saved on this device for offline use.' : ''}
      </p>
    </WorkspacePage>
  );
}
