'use client';

import {
  beginGoogleSignIn,
  catalogService,
  useCatalogMutation,
  useChapterContent,
  useChapterContentFolders,
  useChapters,
  useMe,
  useSubjects,
} from 'app-frontend';
import type { ChapterContent, ChapterContentKind, Id } from 'app-shared';
import {
  AlertCircle,
  Check,
  Download,
  ExternalLink,
  FileArchive,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  LibraryBig,
  Link2,
  LockKeyhole,
  Pencil,
  RotateCw,
  StickyNote,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { useToast } from '@/components/toast-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { fieldControlClassName } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { UploadProgress } from '@/components/ui/upload-progress';
import { graphemeTruncate } from '@/lib/format';
import { useAuthView } from '@/lib/use-auth-view';
import { cn } from '@/lib/utils';
import { ensureZipFile } from '@/lib/zip';

const controlClass = fieldControlClassName;

type ContentTone = 'destructive' | 'primary' | 'warning' | 'secondary' | 'muted';

const CONTENT_META: Record<
  ChapterContentKind,
  { label: string; icon: typeof FileText; variant: ContentTone; iconClass: string }
> = {
  pdf: {
    label: 'PDF',
    icon: FileText,
    variant: 'destructive',
    iconClass: 'bg-destructive-soft text-destructive',
  },
  image: {
    label: 'Image',
    icon: ImageIcon,
    variant: 'primary',
    iconClass: 'bg-primary-soft text-primary',
  },
  zip: {
    label: 'ZIP',
    icon: FileArchive,
    variant: 'warning',
    iconClass: 'bg-warning-soft text-warning',
  },
  link: {
    label: 'Link',
    icon: Link2,
    variant: 'secondary',
    iconClass: 'bg-secondary text-secondary-foreground',
  },
  note: {
    label: 'Note',
    icon: StickyNote,
    variant: 'muted',
    iconClass: 'bg-muted text-muted-foreground',
  },
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'That action failed. Please try again.';
}

function useAdminAction() {
  const { show } = useToast();
  return {
    fail: (error: unknown) => show(errorMessage(error), 'error'),
    done: (message: string) => show(message, 'success'),
  };
}

function formatSize(bytes: number | null): string {
  if (bytes == null) return 'Size unknown';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unknown' : date.toISOString().slice(0, 10);
}

function safeFileName(content: ChapterContent): string {
  const extension =
    content.kind === 'zip'
      ? 'zip'
      : content.kind === 'pdf'
        ? 'pdf'
        : content.kind === 'image'
          ? (content.mimeType?.split('/')[1] ?? 'img').replace(/[^a-z0-9]/gi, '')
          : 'txt';
  const ext = extension || 'bin';
  const base = graphemeTruncate(
    content.title
      // Legacy rows may already carry one or more file extensions in the title;
      // strip them before appending the canonical one.
      .replace(/\.(?:pdf|zip)(?:\.(?:pdf|zip))*$/i, '')
      .replace(new RegExp(`(?:\\.${ext})+$`, 'i'), '')
      .replace(/[/\\?%*:|"<>]/g, '-')
      .replace(/\s+/g, ' ')
      .trim(),
    100,
  );
  return `${base || 'chapter-content'}.${ext}`;
}

function LoadingShell({ message }: { message: string }) {
  return (
    <Card className="mx-auto max-w-xl">
      <CardContent className="flex items-center gap-3 py-10 text-sm text-muted-foreground">
        <Skeleton className="size-10 rounded-xl" />
        {message}
      </CardContent>
    </Card>
  );
}

function AccessCard({ signedIn }: { signedIn: boolean }) {
  return (
    <Card className="mx-auto max-w-xl">
      <CardContent className="flex flex-col items-center gap-5 py-12 text-center">
        <span className="grid size-14 place-items-center rounded-xl bg-destructive-soft text-destructive">
          <LockKeyhole className="size-7" />
        </span>
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">Instructor access only</h1>
          <p className="text-sm text-muted-foreground">
            {signedIn
              ? 'Your account does not have instructor privileges. Sign in with an admin account to manage chapter content.'
              : 'Sign in with an instructor account to manage chapter content.'}
          </p>
        </div>
        {!signedIn && (
          <Button size="lg" onClick={() => beginGoogleSignIn('/admin')}>
            Sign in as instructor
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function ContentLoading() {
  return (
    <div className="space-y-2" aria-busy="true">
      {[0, 1, 2].map((item) => (
        <div
          key={item}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border px-3 py-3"
        >
          <div className="flex items-center gap-3">
            <Skeleton className="size-10 rounded-xl" />
            <div className="space-y-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-24" />
            </div>
          </div>
          <Skeleton className="h-9 w-32" />
        </div>
      ))}
    </div>
  );
}

function UploadTile({
  label,
  hint,
  accept,
  icon: Icon,
  disabled,
  onFile,
}: {
  label: string;
  hint: string;
  accept: string;
  icon: typeof FileText;
  disabled: boolean;
  onFile: (file: File) => void | Promise<void>;
}) {
  return (
    <label className="flex min-h-32 cursor-pointer flex-col gap-2 rounded-xl border border-border p-3 transition-colors hover:border-primary/40 hover:bg-primary-soft">
      <span className="flex items-center gap-2 text-sm font-medium">
        <Icon className="size-4 text-primary" />
        {label}
      </span>
      <span className="text-xs text-muted-foreground">{hint}</span>
      <input
        type="file"
        accept={accept}
        disabled={disabled}
        className="w-full"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void onFile(file);
          event.target.value = '';
        }}
      />
    </label>
  );
}

export function AdminContentManager({
  initialSubjectId = '',
  initialChapterId = '',
}: {
  initialSubjectId?: Id;
  initialChapterId?: Id;
} = {}) {
  // Passed in by the page, which reads ?subject and ?chapter on the server.
  const subjectParam = initialSubjectId;
  const chapterParam = initialChapterId;

  const { signedIn, profile } = useAuthView();
  const { isLoading: authLoading } = useMe();
  const isAdmin = profile?.role === 'admin';

  const [subjectId, setSubjectId] = useState(subjectParam);
  const [chapterId, setChapterId] = useState(chapterParam);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState('');
  const [progressState, setProgressState] = useState<{
    value: number;
    label: string;
  } | null>(null);
  const [uploadFolderId, setUploadFolderId] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [prevParams, setPrevParams] = useState({ subjectParam, chapterParam });

  // Sync URL/search params into local selection during render (React-supported
  // "adjust state when props change" pattern; avoids setState-in-effect lint).
  if (prevParams.subjectParam !== subjectParam || prevParams.chapterParam !== chapterParam) {
    setPrevParams({ subjectParam, chapterParam });
    setSubjectId(subjectParam);
    setChapterId(chapterParam);
    setDownloadError('');
    setUploadFolderId('');
  }

  const {
    data: subjects = [],
    isLoading: subjectsLoading,
    isError: subjectsError,
    error: subjectsErrorValue,
    refetch: refetchSubjects,
  } = useSubjects();
  const {
    data: chapters = [],
    isLoading: chaptersLoading,
    isError: chaptersError,
    error: chaptersErrorValue,
    refetch: refetchChapters,
  } = useChapters(isAdmin ? subjectId || undefined : undefined);
  // Clear a stale chapter selection when the subject is cleared or chapters change.
  if (!subjectId && chapterId) {
    setChapterId('');
  } else if (
    subjectId &&
    chapterId &&
    !chaptersLoading &&
    !chaptersError &&
    !chapters.some((chapter) => chapter.id === chapterId)
  ) {
    setChapterId('');
  }
  const selectedChapter = chapters.find((chapter) => chapter.id === chapterId);
  const contentQuery = useChapterContent(isAdmin && chapterId ? chapterId : undefined);
  const foldersQuery = useChapterContentFolders(isAdmin && chapterId ? chapterId : undefined);
  const contents = contentQuery.data ?? [];
  const folders = foldersQuery.data ?? [];
  // Drop a deleted folder from the upload target once the list catches up.
  if (
    uploadFolderId &&
    !foldersQuery.isLoading &&
    !folders.some((folder) => folder.id === uploadFolderId)
  ) {
    setUploadFolderId('');
  }
  const action = useAdminAction();

  const refreshContent = () => {
    setDownloadError('');
    void contentQuery.refetch();
    void foldersQuery.refetch();
  };
  const uploadFeedback = (message: string) => ({
    onError: (error: unknown) => {
      setProgressState(null);
      action.fail(error);
    },
    onSuccess: () => {
      setProgressState(null);
      refreshContent();
      action.done(message);
    },
  });
  const progressFor = (label: string) => (loaded: number, total: number) => {
    setProgressState({ value: total > 0 ? (loaded / total) * 100 : 0, label });
  };

  const uploadPdf = useCatalogMutation(
    (input: {
      chapterId: Id;
      title: string;
      file: File;
      folderId?: Id;
      onProgress?: (loaded: number, total: number) => void;
    }) =>
      catalogService.uploadPdf(input.chapterId, input.title, input.file, {
        onProgress: input.onProgress,
        folderId: input.folderId,
      }),
  );
  const uploadImage = useCatalogMutation(
    (input: {
      chapterId: Id;
      title: string;
      file: File;
      folderId?: Id;
      onProgress?: (loaded: number, total: number) => void;
    }) =>
      catalogService.uploadImage(input.chapterId, input.title, input.file, {
        onProgress: input.onProgress,
        folderId: input.folderId,
      }),
  );
  const uploadZip = useCatalogMutation(
    (input: {
      chapterId: Id;
      file: File;
      title?: string;
      folderId?: Id;
      onProgress?: (loaded: number, total: number) => void;
    }) =>
      catalogService.uploadZip(input.chapterId, input.file, input.title, {
        onProgress: input.onProgress,
        folderId: input.folderId,
      }),
  );
  const addLink = useCatalogMutation(
    (input: { chapterId: Id; title: string; kind: 'link' | 'note'; url?: string; folderId?: Id }) =>
      catalogService.createLinkContent(input.chapterId, input),
  );
  const removeContent = useCatalogMutation(catalogService.deleteContent);
  const createFolder = useCatalogMutation((input: { chapterId: Id; name: string }) =>
    catalogService.createFolder(input.chapterId, input.name),
  );
  const renameFolder = useCatalogMutation((input: { id: Id; name: string }) =>
    catalogService.updateFolder(input.id, input.name),
  );
  const deleteFolder = useCatalogMutation(catalogService.deleteFolder);
  const moveContent = useCatalogMutation((input: { id: Id; folderId: Id | null }) =>
    catalogService.moveContent(input.id, input.folderId),
  );

  async function download(content: ChapterContent) {
    if (content.kind === 'link' || content.kind === 'note') return;
    setBusyId(content.id);
    setDownloadError('');
    try {
      const blob = await catalogService.downloadContent(content.id);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = safeFileName(content);
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      action.done('Download started.');
    } catch (error) {
      const detail = errorMessage(error);
      setDownloadError(`Couldn't download “${content.title}”: ${detail}`);
      action.fail(error);
    } finally {
      setBusyId(null);
    }
  }

  if (authLoading) return <LoadingShell message="Checking instructor access…" />;
  if (!isAdmin) return <AccessCard signedIn={signedIn} />;

  const uploading =
    uploadPdf.isPending || uploadImage.isPending || uploadZip.isPending || addLink.isPending;
  const folderMutationPending = createFolder.isPending || renameFolder.isPending;
  const folderPending = folderMutationPending || deleteFolder.isPending;
  const selectedFolderName = folders.find((folder) => folder.id === uploadFolderId)?.name;
  const folderCount = (folderId: Id) =>
    contents.filter((content) => content.folderId === folderId).length;

  const contentGroups = folders
    .map((folder) => ({
      id: folder.id,
      name: folder.name,
      items: contents.filter((content) => content.folderId === folder.id),
    }))
    .filter((group) => group.items.length > 0);
  const rootContents = contents.filter((content) => !content.folderId);

  function renderContentRow(content: ChapterContent) {
    const meta = CONTENT_META[content.kind];
    const Icon = meta.icon;
    const isFile = content.kind !== 'link' && content.kind !== 'note';
    return (
      <div
        key={content.id}
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3 py-3"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={cn('grid size-10 shrink-0 place-items-center rounded-xl', meta.iconClass)}
          >
            <Icon className="size-5" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {content.url ? (
                <a
                  href={content.url}
                  target="_blank"
                  rel="noreferrer"
                  className="truncate text-sm font-medium hover:underline"
                >
                  {content.title}
                </a>
              ) : (
                <span className="truncate text-sm font-medium">{content.title}</span>
              )}
              <Badge variant={meta.variant}>{meta.label}</Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {formatSize(content.sizeBytes)} · Added {formatDate(content.createdAt)}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {folders.length > 0 && (
            <select
              value={content.folderId ?? ''}
              disabled={moveContent.isPending}
              aria-label={`Folder for ${content.title}`}
              title="Move to folder"
              className={cn(controlClass, 'min-h-10 w-36 py-1 text-xs')}
              onChange={(event) => {
                const folderId = event.target.value || null;
                moveContent.mutate(
                  { id: content.id, folderId },
                  {
                    onError: action.fail,
                    onSuccess: () => {
                      refreshContent();
                      action.done(folderId ? 'Content moved.' : 'Content moved to chapter root.');
                    },
                  },
                );
              }}
            >
              <option value="">No folder</option>
              {folders.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.name}
                </option>
              ))}
            </select>
          )}
          {content.url ? (
            <a
              href={content.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-medium transition-colors hover:border-primary/40 hover:bg-primary-soft hover:text-primary"
            >
              <ExternalLink className="size-3.5" /> Open
            </a>
          ) : (
            <span className="inline-flex min-h-11 items-center px-2 text-xs text-muted-foreground">
              No link
            </span>
          )}
          <Button
            size="sm"
            variant="outline"
            disabled={!isFile || busyId === content.id}
            title={isFile ? `Download ${content.title}` : 'Only uploaded files can be downloaded'}
            onClick={() => void download(content)}
          >
            <Download /> Download
          </Button>
          <Button
            size="icon"
            variant="ghost"
            disabled={removeContent.isPending}
            aria-label={`Delete ${content.title}`}
            onClick={() =>
              removeContent.mutate(content.id, {
                onError: action.fail,
                onSuccess: () => {
                  refreshContent();
                  action.done('Content deleted.');
                },
              })
            }
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">Instructor workspace</p>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Content manager</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Upload PDFs, images and ZIP archives, group them in folders, or add links and notes for
            each chapter.
          </p>
        </div>
        <Badge variant="primary">Administrator</Badge>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Choose a chapter</CardTitle>
          <CardDescription>
            Select a subject first, then pick the chapter to manage.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <label className="block max-w-sm space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">Subject</span>
            <select
              className={controlClass}
              value={subjectId}
              disabled={subjectsLoading}
              onChange={(event) => {
                setSubjectId(event.target.value);
                setChapterId('');
                setUploadFolderId('');
              }}
            >
              <option value="">{subjectsLoading ? 'Loading subjects…' : 'Select subject'}</option>
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </select>
          </label>

          {subjectsError && (
            <div
              role="alert"
              className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-destructive-soft p-3 text-xs text-destructive"
            >
              <AlertCircle className="size-3.5 shrink-0" />
              <span className="min-w-0 flex-1">
                Couldn&apos;t load subjects: {errorMessage(subjectsErrorValue)}
              </span>
              <Button
                size="sm"
                variant="ghost"
                disabled={subjectsLoading}
                onClick={() => void refetchSubjects()}
              >
                <RotateCw /> Retry
              </Button>
            </div>
          )}

          {subjectId && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">Chapters</p>
              {chaptersError ? (
                <div
                  role="alert"
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-destructive-soft p-3 text-xs text-destructive"
                >
                  <AlertCircle className="size-3.5 shrink-0" />
                  <span className="min-w-0 flex-1">
                    Couldn&apos;t load chapters: {errorMessage(chaptersErrorValue)}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={chaptersLoading}
                    onClick={() => void refetchChapters()}
                  >
                    <RotateCw /> Retry
                  </Button>
                </div>
              ) : chaptersLoading ? (
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {[0, 1, 2].map((item) => (
                    <Skeleton key={item} className="h-14 rounded-xl" />
                  ))}
                </div>
              ) : chapters.length === 0 ? (
                <p className="text-sm text-muted-foreground">No chapters in this subject yet.</p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {chapters.map((chapter) => (
                    <button
                      key={chapter.id}
                      type="button"
                      onClick={() => {
                        setChapterId(chapter.id);
                        setUploadFolderId('');
                      }}
                      className={cn(
                        'flex min-h-14 flex-col items-start justify-center rounded-xl border px-3 py-2 text-left text-sm transition-colors',
                        chapter.id === chapterId
                          ? 'border-primary/40 bg-primary-soft text-primary'
                          : 'border-border hover:border-primary/40 hover:bg-muted',
                      )}
                    >
                      <span className="font-medium">{chapter.title}</span>
                      <span className="text-xs text-muted-foreground">
                        {chapter.weightPercent}% weight
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {!chapterId && (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <span className="grid size-14 place-items-center rounded-xl bg-primary-soft text-primary">
              <FolderOpen className="size-7" />
            </span>
            <p className="text-sm font-medium">No chapter selected</p>
            <p className="text-sm text-muted-foreground">
              Choose a chapter above to upload and manage its content.
            </p>
          </CardContent>
        </Card>
      )}

      {chapterId && (
        <>
          <Card>
            <CardHeader>
              <div className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-xl bg-primary-soft text-primary">
                  <Upload className="size-5" />
                </span>
                <div>
                  <CardTitle>Upload chapter content</CardTitle>
                  <CardDescription>
                    Adding files to {selectedChapter?.title ?? 'this chapter'}
                    {selectedFolderName ? ` · folder “${selectedFolderName}”` : ''}.
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              <label className="block max-w-sm space-y-1.5">
                <span className="text-xs font-medium text-muted-foreground">Add to folder</span>
                <select
                  className={controlClass}
                  value={uploadFolderId}
                  onChange={(event) => setUploadFolderId(event.target.value)}
                >
                  <option value="">Chapter root (no folder)</option>
                  {folders.map((folder) => (
                    <option key={folder.id} value={folder.id}>
                      {folder.name}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid gap-3 md:grid-cols-3">
                <UploadTile
                  label="PDF file"
                  hint="Study notes, handouts or past papers."
                  accept="application/pdf"
                  icon={FileText}
                  disabled={uploading}
                  onFile={(file) => {
                    const label = 'Uploading PDF…';
                    setProgressState({ value: 0, label });
                    uploadPdf.mutate(
                      {
                        chapterId,
                        title: file.name,
                        file,
                        folderId: uploadFolderId || undefined,
                        onProgress: progressFor(label),
                      },
                      uploadFeedback('PDF uploaded.'),
                    );
                  }}
                />
                <UploadTile
                  label="Chapter image"
                  hint="Diagrams and reference images."
                  accept="image/*"
                  icon={ImageIcon}
                  disabled={uploading}
                  onFile={(file) => {
                    const label = 'Uploading image…';
                    setProgressState({ value: 0, label });
                    uploadImage.mutate(
                      {
                        chapterId,
                        title: file.name,
                        file,
                        folderId: uploadFolderId || undefined,
                        onProgress: progressFor(label),
                      },
                      uploadFeedback('Image uploaded.'),
                    );
                  }}
                />
                <UploadTile
                  label="ZIP archive"
                  hint="Bundle multiple files in one archive."
                  accept=".zip,application/zip,application/x-zip-compressed"
                  icon={FileArchive}
                  disabled={uploading}
                  onFile={async (file) => {
                    const label = 'Compressing and uploading ZIP…';
                    setProgressState({ value: 0, label });
                    try {
                      const prepared = await ensureZipFile(file);
                      uploadZip.mutate(
                        {
                          chapterId,
                          file: prepared,
                          title: prepared.name,
                          folderId: uploadFolderId || undefined,
                          onProgress: progressFor(label),
                        },
                        uploadFeedback('ZIP uploaded.'),
                      );
                    } catch (error) {
                      setProgressState(null);
                      action.fail(error);
                    }
                  }}
                />
              </div>

              <UploadProgress value={progressState?.value ?? null} label={progressState?.label} />

              <form
                className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto]"
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = new FormData(event.currentTarget);
                  addLink.mutate(
                    {
                      chapterId,
                      title: String(form.get('title') ?? ''),
                      kind: String(form.get('kind') ?? 'link') as 'link' | 'note',
                      url: String(form.get('url') ?? '') || undefined,
                      folderId: uploadFolderId || undefined,
                    },
                    uploadFeedback('Content added.'),
                  );
                  event.currentTarget.reset();
                }}
              >
                <input name="title" required placeholder="Title" className={controlClass} />
                <select name="kind" className={controlClass} defaultValue="link">
                  <option value="link">Link</option>
                  <option value="note">Note</option>
                </select>
                <input name="url" placeholder="https://..." className={controlClass} />
                <Button type="submit" disabled={uploading}>
                  <Link2 /> Add
                </Button>
              </form>
              <p className="text-xs text-muted-foreground">
                Files are stored in private storage. Signed “Open” links expire after an hour, so
                reopen the page to refresh them.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-xl bg-secondary text-secondary-foreground">
                  <LibraryBig className="size-5" />
                </span>
                <div>
                  <CardTitle>Chapter content</CardTitle>
                  <CardDescription>
                    {contentQuery.isLoading
                      ? 'Loading content…'
                      : contentQuery.isError
                        ? "Couldn't load content."
                        : `${contents.length} item${contents.length === 1 ? '' : 's'} · ${folders.length} folder${folders.length === 1 ? '' : 's'}.`}
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {downloadError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive-soft px-3 py-2 text-xs text-destructive"
                >
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                  <span>{downloadError}</span>
                </div>
              )}

              <section
                aria-label="Folders"
                className="space-y-3 rounded-xl border border-border bg-muted/20 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Folder className="size-4 text-primary" aria-hidden />
                    <h3 className="text-sm font-medium">Folders</h3>
                    <Badge variant="muted" size="sm">
                      {folders.length}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Use folders to group related files for this chapter.
                  </p>
                </div>

                <form
                  className="flex flex-col gap-2 sm:flex-row"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const name = newFolderName.trim();
                    if (!name) return;
                    createFolder.mutate(
                      { chapterId, name },
                      {
                        onError: action.fail,
                        onSuccess: (folder) => {
                          setNewFolderName('');
                          refreshContent();
                          setUploadFolderId(folder.id);
                          action.done('Folder created.');
                        },
                      },
                    );
                  }}
                >
                  <input
                    value={newFolderName}
                    onChange={(event) => setNewFolderName(event.target.value)}
                    maxLength={120}
                    placeholder="New folder name"
                    aria-label="New folder name"
                    className={cn(controlClass, 'sm:max-w-xs')}
                  />
                  <Button type="submit" size="sm" disabled={folderPending || !newFolderName.trim()}>
                    <FolderPlus /> Create folder
                  </Button>
                </form>

                {foldersQuery.isError ? (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-destructive-soft p-2.5 text-xs text-destructive"
                  >
                    <AlertCircle className="size-3.5 shrink-0" />
                    <span className="min-w-0 flex-1">
                      Couldn&apos;t load folders: {errorMessage(foldersQuery.error)}
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={foldersQuery.isFetching}
                      onClick={() => void foldersQuery.refetch()}
                    >
                      <RotateCw /> Retry
                    </Button>
                  </div>
                ) : foldersQuery.isLoading ? (
                  <div className="space-y-2" aria-busy="true">
                    <Skeleton className="h-10 rounded-lg" />
                    <Skeleton className="h-10 rounded-lg" />
                  </div>
                ) : folders.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No folders yet. Create one above, then upload files into it.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {folders.map((folder) => (
                      <li
                        key={folder.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2"
                      >
                        {renamingFolderId === folder.id ? (
                          <form
                            className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
                            onSubmit={(event) => {
                              event.preventDefault();
                              const name = renameValue.trim();
                              if (!name) return;
                              renameFolder.mutate(
                                { id: folder.id, name },
                                {
                                  onError: action.fail,
                                  onSuccess: () => {
                                    setRenamingFolderId(null);
                                    setRenameValue('');
                                    refreshContent();
                                    action.done('Folder renamed.');
                                  },
                                },
                              );
                            }}
                          >
                            <input
                              value={renameValue}
                              onChange={(event) => setRenameValue(event.target.value)}
                              maxLength={120}
                              aria-label={`Rename folder ${folder.name}`}
                              className={cn(controlClass, 'min-h-9 min-w-0 flex-1 py-1')}
                            />
                            <Button
                              size="sm"
                              type="submit"
                              disabled={folderPending || !renameValue.trim()}
                            >
                              <Check /> Save
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              type="button"
                              onClick={() => {
                                setRenamingFolderId(null);
                                setRenameValue('');
                              }}
                            >
                              <X /> Cancel
                            </Button>
                          </form>
                        ) : (
                          <>
                            <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
                              <Folder className="size-4 shrink-0 text-primary" aria-hidden />
                              <span className="truncate" dir="auto">
                                {folder.name}
                              </span>
                              <Badge variant="muted" size="sm">
                                {folderCount(folder.id)}
                              </Badge>
                            </span>
                            <span className="flex shrink-0 items-center gap-1">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setRenamingFolderId(folder.id);
                                  setRenameValue(folder.name);
                                }}
                              >
                                <Pencil className="size-3.5" /> Rename
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={deleteFolder.isPending}
                                onClick={() => {
                                  const label = `Delete folder “${folder.name}”? Files inside stay in the chapter root.`;
                                  if (!window.confirm(label)) return;
                                  deleteFolder.mutate(folder.id, {
                                    onError: action.fail,
                                    onSuccess: () => {
                                      if (uploadFolderId === folder.id) setUploadFolderId('');
                                      refreshContent();
                                      action.done(
                                        'Folder deleted. Files moved to the chapter root.',
                                      );
                                    },
                                  });
                                }}
                              >
                                <Trash2 className="size-3.5" /> Delete
                              </Button>
                            </span>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {contentQuery.isError ? (
                <div
                  role="alert"
                  className="space-y-2 rounded-lg border border-destructive/30 bg-destructive-soft p-3 text-xs text-destructive"
                >
                  <p className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                    <span>Couldn&apos;t load content: {errorMessage(contentQuery.error)}</span>
                  </p>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={contentQuery.isFetching}
                    onClick={() => void contentQuery.refetch()}
                  >
                    <RotateCw /> Retry
                  </Button>
                </div>
              ) : contentQuery.isLoading ? (
                <ContentLoading />
              ) : contents.length === 0 ? (
                <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border py-10 text-center">
                  <FolderOpen className="size-6 text-muted-foreground" />
                  <p className="text-sm font-medium">No content for this chapter</p>
                  <p className="text-sm text-muted-foreground">
                    Use the upload options above to add the first item.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {contentGroups.map((group) => (
                    <section key={group.id} className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Folder className="size-4 text-primary" aria-hidden />
                        <h4 className="text-sm font-medium" dir="auto">
                          {group.name}
                        </h4>
                        <Badge variant="muted" size="sm">
                          {group.items.length}
                        </Badge>
                      </div>
                      <div className="space-y-2">
                        {group.items.map((content) => renderContentRow(content))}
                      </div>
                    </section>
                  ))}
                  {rootContents.length > 0 && (
                    <section className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <FolderOpen className="size-4 text-muted-foreground" aria-hidden />
                        <h4 className="text-sm font-medium">
                          {folders.length > 0 ? 'Chapter root' : 'All content'}
                        </h4>
                        <Badge variant="muted" size="sm">
                          {rootContents.length}
                        </Badge>
                      </div>
                      <div className="space-y-2">
                        {rootContents.map((content) => renderContentRow(content))}
                      </div>
                    </section>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
