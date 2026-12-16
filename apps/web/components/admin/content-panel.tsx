'use client';

import {
  catalogService,
  useCatalogMutation,
  useChapterContent,
  useChapters,
  useSubjects,
  useSubjectTree,
} from 'app-frontend';
import type { Id } from 'app-shared';
import { FileText, FolderOpen, Image as ImageIcon, Link2, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { UploadProgress } from '@/components/ui/upload-progress';
import { inputClass, Row, useAdminAction } from './admin-shared';

export function ContentPanel() {
  const { data: subjects = [] } = useSubjects();
  const [subjectId, setSubjectId] = useState('');
  const { data: chapters = [] } = useChapters(subjectId || undefined);
  const [chapterId, setChapterId] = useState('');
  const { data: tree } = useSubjectTree(subjectId || undefined);
  const { data: contents = [] } = useChapterContent(chapterId || undefined);
  const [progressState, setProgressState] = useState<{
    value: number;
    label: string;
  } | null>(null);
  const action = useAdminAction();

  const uploadPdf = useCatalogMutation(
    (input: {
      chapterId: Id;
      title: string;
      file: File;
      onProgress?: (loaded: number, total: number) => void;
    }) =>
      catalogService.uploadPdf(input.chapterId, input.title, input.file, {
        onProgress: input.onProgress,
      }),
  );
  const uploadImage = useCatalogMutation(
    (input: {
      chapterId: Id;
      title: string;
      file: File;
      onProgress?: (loaded: number, total: number) => void;
    }) =>
      catalogService.uploadImage(input.chapterId, input.title, input.file, {
        onProgress: input.onProgress,
      }),
  );
  const addLink = useCatalogMutation(
    (input: { chapterId: Id; title: string; kind: 'link' | 'note'; url?: string }) =>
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
              setChapterId('');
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
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    const label = 'Uploading PDF…';
                    setProgressState({ value: 0, label });
                    uploadPdf.mutate(
                      {
                        chapterId,
                        title: file.name,
                        file,
                        onProgress: (loaded, total) =>
                          setProgressState({
                            value: total > 0 ? (loaded / total) * 100 : 0,
                            label,
                          }),
                      },
                      {
                        onError: (error) => {
                          setProgressState(null);
                          action.fail(error);
                        },
                        onSuccess: () => {
                          setProgressState(null);
                          action.done('PDF uploaded.');
                        },
                      },
                    );
                    event.target.value = '';
                  }}
                />
              </div>
              <div className="space-y-2 rounded-lg border border-border p-3">
                <p className="text-sm font-medium">Chapter image</p>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    const label = 'Uploading image…';
                    setProgressState({ value: 0, label });
                    uploadImage.mutate(
                      {
                        chapterId,
                        title: file.name,
                        file,
                        onProgress: (loaded, total) =>
                          setProgressState({
                            value: total > 0 ? (loaded / total) * 100 : 0,
                            label,
                          }),
                      },
                      {
                        onError: (error) => {
                          setProgressState(null);
                          action.fail(error);
                        },
                        onSuccess: () => {
                          setProgressState(null);
                          action.done('Image uploaded.');
                        },
                      },
                    );
                    event.target.value = '';
                  }}
                />
              </div>
            </div>
            <UploadProgress value={progressState?.value ?? null} label={progressState?.label} />

            <form
              className="flex flex-wrap gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                addLink.mutate(
                  {
                    chapterId,
                    title: String(form.get('title') ?? ''),
                    kind: String(form.get('kind') ?? 'link') as 'link' | 'note',
                    url: String(form.get('url') ?? '') || undefined,
                  },
                  { onError: action.fail, onSuccess: () => action.done('Content added.') },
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
                    {content.kind === 'image' ? (
                      content.url ? (
                        // biome-ignore lint/performance/noImgElement: signed storage URL, any host
                        <img
                          src={content.url}
                          alt={content.title}
                          className="size-10 rounded object-cover"
                        />
                      ) : (
                        <ImageIcon className="size-4" />
                      )
                    ) : content.kind === 'pdf' ? (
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
