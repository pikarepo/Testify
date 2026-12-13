import type { Id } from 'app-shared';

/**
 * RFC 6266/5987 Content-Disposition builder for user-authored content titles.
 *
 * A raw non-ASCII `filename="..."` is not a legal HTTP header value: Bun's
 * Headers implementation rejects it and the download returns a 500. We emit a
 * safe ASCII `filename` for legacy clients plus an encoded `filename*` that
 * preserves Urdu/Arabic/emoji/CJK names.
 */
const REPEATED_CONTENT_EXTENSION = /\.(?:pdf|zip)(?:\.(?:pdf|zip))*$/i;
const RFC5987_ATTR_CHAR = /^[A-Za-z0-9!#$&+\-.^_`|~]$/;

/** Truncate by grapheme cluster so an emoji is never cut in half. */
function truncateGraphemes(value: string, limit: number): string {
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const graphemes = Array.from(segmenter.segment(value), (part) => part.segment);
  return graphemes.length <= limit ? value : graphemes.slice(0, limit).join('');
}

/** Percent-encode UTF-8 bytes using only RFC 5987 attr-char characters. */
function encodeRfc5987(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let encoded = '';
  for (const byte of bytes) {
    const char = String.fromCharCode(byte);
    encoded += RFC5987_ATTR_CHAR.test(char)
      ? char
      : `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
  }
  return encoded;
}

/**
 * Build a `Content-Disposition` value for a stored content title.
 * `id` is only used as the ASCII fallback when the title has no usable Latin
 * characters, so the header is always valid and never embeds raw Unicode.
 */
export function contentDisposition(title: string, id: Id, mimeType: string): string {
  const extension = mimeType === 'application/zip' ? 'zip' : 'pdf';
  // Intentionally strip C0 control chars + DEL + header/file unsafe chars.
  // biome-ignore lint/suspicious/noControlCharactersInRegex: strip C0 control chars intentionally
  const unsafeChars = /[\u0000-\u001f\u007f"\\/;]+/g;
  const cleaned = title
    .replace(REPEATED_CONTENT_EXTENSION, '')
    .replace(unsafeChars, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const base = truncateGraphemes(cleaned, 100);
  const asciiBase = base
    .normalize('NFKD')
    .replace(/[^\x20-\x7e]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
  const asciiName = `${asciiBase || `content-${id}`}.${extension}`;
  const fullName = `${base || `content-${id}`}.${extension}`;
  return `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeRfc5987(fullName)}`;
}
