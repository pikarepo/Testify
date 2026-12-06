export interface StoredContent {
  path: string;
  mimeType: string;
  sizeBytes: number;
}

export interface SignedContent {
  path: string;
  mimeType: string;
}

/**
 * Private content storage. Object keys are stable and stored in
 * `chapter_contents.storage_path` / `question_assets.*_path`, so a later
 * object-storage move only changes this adapter.
 */
export interface ContentStorage {
  uploadPdf(folder: string, file: File): Promise<StoredContent>;
  uploadImage(folder: string, file: File): Promise<StoredContent>;
  uploadZip(folder: string, file: File, filename?: string): Promise<StoredContent>;
  download(path: string): Promise<ArrayBuffer>;
  /** One-hour capability URL for private content, or null when there is no path. */
  signedUrl(path: string | null | undefined): Promise<string | null>;
  /** Resolve a capability URL token; null when expired or invalid. */
  verifySignedUrl(token: string): Promise<SignedContent | null>;
  remove(path: string | null | undefined): Promise<void>;
}
