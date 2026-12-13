import type { Id } from 'app-shared';
export const COLUMNS = [
  'question_id',
  'image_path',
  'image_title',
  'image_mime_type',
  'image_size_bytes',
  'pdf_path',
  'pdf_title',
  'pdf_mime_type',
  'pdf_size_bytes',
].join(', ');

export interface AssetRow {
  question_id: string;
  image_path: string | null;
  image_title: string | null;
  image_mime_type: string | null;
  image_size_bytes: number | null;
  pdf_path: string | null;
  pdf_title: string | null;
  pdf_mime_type: string | null;
  pdf_size_bytes: number | null;
}

export interface StoredQuestionAsset {
  path: string;
  title: string;
  mimeType: string;
  sizeBytes: number;
}

export interface QuestionAssetSet {
  image?: StoredQuestionAsset;
  pdf?: StoredQuestionAsset;
}

function toAsset(
  path: string | null,
  title: string | null,
  mimeType: string | null,
  sizeBytes: number | null,
): StoredQuestionAsset | undefined {
  // Legacy imports may have a path but no metadata. The path is what keeps an
  // attachment alive; default the rest so the row is never hidden or pruned.
  if (!path) return undefined;
  return {
    path,
    title: title ?? '',
    mimeType: mimeType ?? 'application/octet-stream',
    sizeBytes: sizeBytes ?? 0,
  };
}

export function toAssetSet(row: AssetRow): QuestionAssetSet {
  const image = toAsset(row.image_path, row.image_title, row.image_mime_type, row.image_size_bytes);
  const pdf = toAsset(row.pdf_path, row.pdf_title, row.pdf_mime_type, row.pdf_size_bytes);
  return {
    ...(image ? { image } : {}),
    ...(pdf ? { pdf } : {}),
  };
}

export function toRow(questionId: Id, assets: QuestionAssetSet): AssetRow & { updated_at: string } {
  return {
    question_id: questionId,
    image_path: assets.image?.path ?? null,
    image_title: assets.image?.title ?? '',
    image_mime_type: assets.image?.mimeType ?? null,
    image_size_bytes: assets.image?.sizeBytes ?? null,
    pdf_path: assets.pdf?.path ?? null,
    pdf_title: assets.pdf?.title ?? '',
    pdf_mime_type: assets.pdf?.mimeType ?? null,
    pdf_size_bytes: assets.pdf?.sizeBytes ?? null,
    updated_at: new Date().toISOString(),
  };
}

export function hasAssets(assets: QuestionAssetSet): boolean {
  return Boolean(assets.image || assets.pdf);
}

export function chunks<T>(values: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < values.length; i += size) result.push(values.slice(i, i + size));
  return result;
}

export const UPSERT_ASSETS = `
  insert into public.question_assets (
    question_id, image_path, image_title, image_mime_type, image_size_bytes,
    pdf_path, pdf_title, pdf_mime_type, pdf_size_bytes, updated_at
  )
  select question_id, image_path, image_title, image_mime_type, image_size_bytes,
         pdf_path, pdf_title, pdf_mime_type, pdf_size_bytes, updated_at
  from jsonb_to_recordset($1::jsonb) as x(
    question_id uuid, image_path text, image_title text, image_mime_type text,
    image_size_bytes bigint, pdf_path text, pdf_title text, pdf_mime_type text,
    pdf_size_bytes bigint, updated_at timestamptz
  )
  on conflict (question_id) do update set
    image_path = excluded.image_path,
    image_title = excluded.image_title,
    image_mime_type = excluded.image_mime_type,
    image_size_bytes = excluded.image_size_bytes,
    pdf_path = excluded.pdf_path,
    pdf_title = excluded.pdf_title,
    pdf_mime_type = excluded.pdf_mime_type,
    pdf_size_bytes = excluded.pdf_size_bytes,
    updated_at = excluded.updated_at`;
