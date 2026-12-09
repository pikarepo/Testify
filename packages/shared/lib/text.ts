/**
 * Canonical key for human-authored titles/prompts: NFC composition, a single
 * space for every Unicode whitespace run (including NBSP), trimmed, and
 * lowercase. Used for duplicate detection — never for stored content.
 */
export function canonicalTextKey(value: string): string {
  return value
    .normalize('NFC')
    .replace(/[\p{Z}\s]+/gu, ' ')
    .trim()
    .toLowerCase();
}

/** Case-preserving form of the key, for content that must keep its casing. */
export function canonicalText(value: string): string {
  return value
    .normalize('NFC')
    .replace(/[\p{Z}\s]+/gu, ' ')
    .trim();
}
