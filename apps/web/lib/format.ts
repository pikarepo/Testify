/** Locale from the root <html lang>, kept in sync by LocaleSwitcher. */
function currentLocale(): string {
  if (typeof document === 'undefined') return 'en-US';
  return document.documentElement.lang === 'ur' ? 'ur-PK' : 'en-US';
}

/** Split by grapheme cluster so emoji, Urdu marks and ZWJ sequences stay whole. */
function graphemes(value: string): string[] {
  if (typeof Intl.Segmenter === 'function') {
    return Array.from(
      new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(value),
      (part) => part.segment,
    );
  }
  return Array.from(value);
}

export function graphemeTruncate(value: string, limit: number): string {
  const parts = graphemes(value);
  return parts.length <= limit ? value : parts.slice(0, limit).join('');
}

export function firstGrapheme(value: string): string {
  return graphemes(value)[0] ?? '';
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${Math.round(value)}%`;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(currentLocale(), {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDuration(seconds: number | null | undefined): string {
  if (!seconds || seconds < 0) return '0m';
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export function initials(name: string | null | undefined): string {
  if (!name?.trim()) return '?';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => firstGrapheme(part).toUpperCase() ?? '')
    .join('');
}
