import type { DocumentPickerAsset } from 'expo-document-picker';
import * as DocumentPicker from 'expo-document-picker';

/** Same safe file types the web file-assignment picker accepts. */
export const SAFE_FILE_MIME_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.ms-excel',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.text',
  'application/vnd.oasis.opendocument.spreadsheet',
  'application/vnd.oasis.opendocument.presentation',
  'application/rtf',
  'application/zip',
  'text/plain',
  'text/csv',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'audio/mpeg',
  'audio/wav',
  'video/mp4',
  'video/quicktime',
  'video/webm',
];

/** Image types accepted for paper pages. */
export const PAPER_IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

/**
 * React Native's FormData sends a file, not a browser Blob, when the value is
 * an object with `uri`, `name` and `type`. The upload hooks share the web
 * `File` type, so the picked asset is adapted at this platform boundary only.
 */
function toUploadFile(asset: DocumentPickerAsset, fallbackMimeType: string): File {
  const nativeFile = {
    uri: asset.uri,
    name: asset.name,
    type: asset.mimeType ?? fallbackMimeType,
  };
  return nativeFile as unknown as File;
}

export interface PickedUploadFile {
  file: File;
  name: string;
  mimeType: string;
  size: number | undefined;
}

function toPickedUploadFile(
  asset: DocumentPickerAsset,
  fallbackMimeType: string,
): PickedUploadFile {
  const mimeType = asset.mimeType ?? fallbackMimeType;
  return {
    file: toUploadFile(asset, fallbackMimeType),
    name: asset.name,
    mimeType,
    size: asset.size,
  };
}

/** Picks one safe assignment file from the device. Returns null when cancelled. */
export async function pickAssignmentFile(): Promise<PickedUploadFile | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: SAFE_FILE_MIME_TYPES,
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset) return null;
  return toPickedUploadFile(asset, 'application/octet-stream');
}

/** Picks one or more paper page photos. Returns an empty list when cancelled. */
export async function pickPaperPageFiles(): Promise<PickedUploadFile[]> {
  const result = await DocumentPicker.getDocumentAsync({
    type: PAPER_IMAGE_MIME_TYPES,
    copyToCacheDirectory: true,
    multiple: true,
  });
  if (result.canceled) return [];
  return result.assets.map((asset) => toPickedUploadFile(asset, 'image/jpeg'));
}
