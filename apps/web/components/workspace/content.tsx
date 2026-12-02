'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useSubjectTree } from 'app-frontend';
import type { ChapterContent } from 'app-shared';
import {
  BookOpen,
  ChevronDown,
  Download,
  ExternalLink,
  FileArchive,
  FileText,
  FolderDown,
  ImageIcon,
  Layers3,
  Link2,
  Loader2,
} from 'lucide-react';
import { useMemo, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { SearchInput } from '@/components/ui/input';
import { StatusPill } from '@/components/workspace/primitives';
import { useStudentAccess } from '@/lib/student/access';
import { useOfflineDownloads } from '@/lib/student/hooks';
import {
  downloadContent,
  openOfflineDownload,
  removeOfflineDownload,
} from '@/lib/student/offline';
import { cn } from '@/lib/utils';
import { useWorkspaceScope } from './scope';
import { AccessGate, Empty, FilterChip, Panel, WorkspacePage } from './ui';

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

export function ContentPage() {
  const access = useStudentAccess();
  const queryClient = useQueryClient();
  const { subjects, loadingSubjects, needsClass } = useWorkspaceScope();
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
        description="Content is grouped by chapter, with topics listed underneath."
        actions={
          <SearchInput
            value={query}
            onValueChange={(next) => {
              setQuery(next);
              setChapterLimit(12);
            }}
            placeholder="Search chapters..."
            aria-label="Search chapters and topics"
            className="w-full min-w-0 sm:w-56"
          />
        }
      >
        {loadingSubjects ? (
          <div className="flex flex-wrap gap-2">
            {[0, 1, 2].map((key) => (
              <span key={key} className="h-8 w-28 animate-pulse rounded-full bg-muted" />
            ))}
          </div>
        ) : subjects.length === 0 ? (
          <Empty icon={BookOpen} title="No subjects assigned to your class yet." />
        ) : (
          <div className="flex min-w-0 flex-wrap gap-2">
            {subjects.map((subject) => (
              <FilterChip
                key={subject.id}
                active={selectedSubjectId === subject.id}
                onClick={() => setSubjectId(subject.id)}
              >
                <span dir="auto" className="min-w-0 truncate">
                  {subject.name}
                </span>
              </FilterChip>
            ))}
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
            {visible.map((chapter) => (
              <li key={chapter.id} className="list-row">
                <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p dir="auto" className="t-body break-words font-medium" title={chapter.title}>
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
                    {chapter.contents.length
                      ? `${chapter.contents.length} file${chapter.contents.length === 1 ? '' : 's'}`
                      : 'No files'}
                  </StatusPill>
                </div>

                {/* Downloads stay visible; only the long topic list is folded away. */}
                {chapter.contents.length > 0 ? (
                  <div className="mt-3">
                    <ContentLinks contents={chapter.contents} saveOffline={access.isGuest} />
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
            ))}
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
