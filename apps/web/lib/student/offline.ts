import { catalogService } from 'app-frontend';
import type { ChapterContent } from 'app-shared';
import { graphemeTruncate } from '@/lib/format';
import {
  deleteGuestDownload,
  type GuestDownload,
  getGuestDownload,
  listGuestDownloads,
  putGuestDownload,
} from './guest-store';

export function contentFileName(
  content: Pick<ChapterContent, 'title' | 'kind' | 'mimeType'>,
): string {
  const extension =
    content.kind === 'zip'
      ? 'zip'
      : content.kind === 'pdf'
        ? 'pdf'
        : content.kind === 'image'
          ? (content.mimeType?.split('/')[1] ?? 'img').replace(/[^a-z0-9]/gi, '')
          : 'txt';
  const base = graphemeTruncate(
    (content.title || 'chapter-content')
      .replace(/[/\\?%*:|"<>]/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/(?:\.(?:pdf|zip))+$/i, '')
      .trim(),
    100,
  );
  return `${base || 'chapter-content'}.${extension || 'bin'}`;
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Guests keep downloaded chapter files in IndexedDB as well as saving them to
 * disk, so previously opened content remains available offline. Signed-in
 * students use the existing download-only flow.
 */
export async function downloadContent(
  content: ChapterContent,
  options: { saveOffline?: boolean } = {},
): Promise<void> {
  const blob = await catalogService.downloadContent(content.id);
  if (options.saveOffline) {
    await putGuestDownload({
      id: content.id,
      chapterId: content.chapterId,
      title: content.title,
      fileName: contentFileName(content),
      mimeType: content.mimeType ?? blob.type ?? 'application/octet-stream',
      bytes: await blob.arrayBuffer(),
      savedAt: new Date().toISOString(),
    });
  }
  triggerBlobDownload(blob, contentFileName(content));
}

export async function openOfflineDownload(id: string): Promise<boolean> {
  const download = await getGuestDownload(id);
  if (!download) return false;
  triggerBlobDownload(new Blob([download.bytes], { type: download.mimeType }), download.fileName);
  return true;
}

export async function removeOfflineDownload(id: string): Promise<void> {
  await deleteGuestDownload(id);
}

export async function offlineDownloads(): Promise<GuestDownload[]> {
  return listGuestDownloads();
}

export type { GuestDownload };
