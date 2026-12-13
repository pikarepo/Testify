export function canonicalTextKey(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .normalize('NFC')
    .replace(/[\p{Z}\s]+/gu, ' ')
    .trim()
    .toLowerCase();
}

export function canonicalText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .normalize('NFC')
    .replace(/[\p{Z}\s]+/gu, ' ')
    .trim();
}
